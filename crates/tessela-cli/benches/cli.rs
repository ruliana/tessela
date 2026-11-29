//! `cargo bench -p tessela-cli` prints a table: each command at each bundle size, cold (no
//! parse cache yet) and warm, with the fastest of a few runs and how many pages the warm call
//! parsed. Release build, one call per row.
//!
//! After that table, `other` times every command the table does not cover (lint, index, fence,
//! changes, the edit commands, schema, watch) on the largest bundle: wall time only, since those
//! commands do not report pages parsed. Read-only commands print cold / warm like the table; an
//! edit command changes the bundle, so it runs on a different page each time, warm, and prints
//! the fastest of a few calls.

#[path = "../tests/support/mod.rs"]
mod support;

mod other {
    use super::support;
    use std::io::{Read, Write};
    use std::path::Path;
    use std::process::{Command, Stdio};
    use std::time::Instant;

    const BIN: &str = env!("CARGO_BIN_EXE_tessela");

    /// One call of the tool; the wall time in ms. Stdin is closed unless `input` is given.
    fn call(args: &[&str], input: Option<&[u8]>) -> (f64, String) {
        let start = Instant::now();
        let mut child = Command::new(BIN)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        child
            .stdin
            .take()
            .unwrap()
            .write_all(input.unwrap_or(b""))
            .ok();
        let out = child.wait_with_output().unwrap();
        let ms = start.elapsed().as_secs_f64() * 1_000.0;
        // Exit 1 is `lint` saying it found something (the generated journals have no frontmatter).
        let ok = out.status.success() || (args[0] == "lint" && out.status.code() == Some(1));
        assert!(
            ok,
            "{args:?}: {}{:.300}",
            String::from_utf8_lossy(&out.stderr),
            String::from_utf8_lossy(&out.stdout)
        );
        (ms, String::from_utf8_lossy(&out.stdout).into_owned())
    }

    fn fastest(times: usize, mut f: impl FnMut(usize) -> f64) -> f64 {
        (0..times).map(&mut f).fold(f64::MAX, f64::min)
    }

    /// Cold (no parse cache) and warm time of a read-only command.
    fn read_only(name: &str, root: &Path, args: &[&str], input: Option<&[u8]>) {
        let root = root.to_str().unwrap();
        // Some commands take the folder as an argument, the rest as `-b`.
        let positional = ["lint", "index", "vocab", "query"].contains(&args[0]);
        let args: Vec<&str> = if positional {
            args.iter().copied().chain([root]).collect()
        } else {
            args.iter().copied().chain(["-b", root]).collect()
        };
        let cold = fastest(2, |_| {
            let _ = std::fs::remove_dir_all(Path::new(root).join(".tessela"));
            call(&args, input).0
        });
        let warm = fastest(5, |_| call(&args, input).0);
        println!("{name:<26}{cold:>10.1} / {warm:.1} ms");
    }

    /// A command that changes the bundle: `f(i)` does the i-th call (on its own page).
    fn editing(name: &str, times: usize, f: impl FnMut(usize) -> f64) {
        println!("{name:<26}{:>10} / {:.1} ms", "-", fastest(times, f));
    }

    pub fn run(root: &Path, filter: Option<&String>) {
        // The generator puts every tenth topic at the root, the rest under `topics/`.
        let topic = |n: usize| {
            if n.is_multiple_of(10) {
                format!("topic-{n}.md")
            } else {
                format!("topics/topic-{n}.md")
            }
        };
        let wanted = |n: &str| filter.is_none_or(|f| n.contains(f.as_str()));
        let r = root.to_str().unwrap();
        println!("\nother commands at 3000 topics, cold / warm (edit commands: warm only)");
        type Read<'a> = (&'a str, &'a [&'a str], Option<&'a [u8]>);
        let reads: &[Read] = &[
            ("lint", &["lint", "--json"], None),
            ("index", &["index", "--json"], None),
            (
                "index --recursive",
                &["index", "--recursive", "--json"],
                None,
            ),
            (
                "index --dir topics",
                &["index", "--dir", "topics", "--json"],
                None,
            ),
            (
                "vocab --unwritten",
                &["vocab", "--unwritten", "--json"],
                None,
            ),
            (
                "query --task open",
                &["query", "--task", "open", "--limit", "20", "--json"],
                None,
            ),
            (
                "query --type note",
                &["query", "--type", "note", "--limit", "20", "--json"],
                None,
            ),
            (
                "query --from/--to",
                &[
                    "query",
                    "--from",
                    "2024-02-01",
                    "--to",
                    "2024-02-28",
                    "--json",
                ],
                None,
            ),
            (
                "query --text",
                &["query", "--text", "zebrafish", "--limit", "20", "--json"],
                None,
            ),
            (
                "query --meta",
                &[
                    "query", "--meta", "--text", "Topic 1", "--limit", "20", "--json",
                ],
                None,
            ),
            (
                "fence (query | head)",
                &["fence", "--json"],
                Some(b"query --ref #rust --limit 50 | head 10\n"),
            ),
        ];
        for (name, args, input) in reads {
            if wanted(name) {
                read_only(name, root, args, *input);
            }
        }
        if wanted("schema") {
            let ms = fastest(5, |_| call(&["schema"], None).0);
            println!("{:<26}{:>10} / {ms:.1} ms", "schema", "-");
        }
        if wanted("api") {
            let ms = fastest(5, |_| call(&["api", "--json"], None).0);
            println!("{:<26}{:>10} / {ms:.1} ms", "api", "-");
        }
        if wanted("watch") {
            // Start-up: until it says it is ready (it has looked at every file by then).
            let ms = fastest(3, |_| {
                let start = Instant::now();
                let mut child = Command::new(BIN)
                    .args(["watch", r, "--json", "--exit-on-stdin-close"])
                    .stdin(Stdio::piped())
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null())
                    .spawn()
                    .unwrap();
                let mut out = child.stdout.take().unwrap();
                let mut seen = Vec::new();
                let mut byte = [0u8; 1];
                while !seen.ends_with(b"\n") && out.read(&mut byte).unwrap() == 1 {
                    seen.push(byte[0]);
                }
                let ms = start.elapsed().as_secs_f64() * 1_000.0;
                drop(child.stdin.take());
                child.wait().unwrap();
                ms
            });
            println!("{:<26}{:>10} / {ms:.1} ms", "watch (to ready)", "-");
        }
        if wanted("changes") {
            let git = |args: &[&str]| {
                let ok = Command::new("git")
                    .args(["-C", r, "-c", "user.name=b", "-c", "user.email=b@b"])
                    .args(args)
                    .output()
                    .unwrap()
                    .status
                    .success();
                assert!(ok, "git {args:?}");
            };
            git(&["init", "-q"]);
            git(&["add", "-A"]);
            git(&["commit", "-q", "-m", "one"]);
            for i in 0..10 {
                let path = root.join(topic(1 + i + i / 9));
                let text = std::fs::read_to_string(&path).unwrap();
                std::fs::write(&path, format!("{text}\n- edited today\n")).unwrap();
            }
            git(&["commit", "-q", "-am", "two"]);
            read_only("changes (10 pages)", root, &["changes", "--json"], None);
            git(&["reset", "-q", "--hard", "HEAD~1"]);
            support::backdate(root);
        }
        // Edit commands: the bundle's cache is warm; each call is on another page.
        let hash_of = |page: &str| -> String {
            let text = call(&["read", "-b", r, page, "--json"], None).1;
            let v: serde_json::Value = serde_json::from_str(&text).unwrap();
            v["hash"].as_str().unwrap().to_string()
        };
        if wanted("read") {
            editing("read", 5, |i| {
                call(&["read", "-b", r, &topic(2 + i), "--json"], None).0
            });
        }
        if wanted("add") {
            editing("add (template)", 5, |i| {
                call(&["add", "-b", r, &format!("new/page-{i}"), "--json"], None).0
            });
        }
        if wanted("save") {
            editing("save (whole page)", 5, |i| {
                let page = topic(3 + i);
                let hash = hash_of(&page);
                let text = std::fs::read_to_string(Path::new(r).join(&page)).unwrap();
                call(
                    &["save", "-b", r, &page, "--expect", &hash, "--json"],
                    Some(format!("{text}\n- one more #rust\n").as_bytes()),
                )
                .0
            });
            editing("save --patch", 5, |i| {
                let page = topic(30 + i);
                let hash = hash_of(&page);
                let text = std::fs::read_to_string(Path::new(r).join(&page)).unwrap();
                let n = text.lines().count();
                let tail = text.lines().last().unwrap();
                let patch = format!(
                    "--- a/{page}\n+++ b/{page}\n@@ -{n},1 +{n},2 @@\n {tail}\n+- patched\n"
                );
                call(
                    &[
                        "save", "-b", r, &page, "--expect", &hash, "--patch", "--json",
                    ],
                    Some(patch.as_bytes()),
                )
                .0
            });
        }
        if wanted("attach") {
            editing("attach (10 KB file)", 5, |i| {
                let bytes: Vec<u8> = (0..10_240).map(|b| (b * 7 + i) as u8).collect();
                call(
                    &["attach", "-b", r, &topic(40 + i), "--ext", "png", "--json"],
                    Some(&bytes),
                )
                .0
            });
        }
        if wanted("rename") {
            editing("rename (page, ~12 links)", 5, |i| {
                call(
                    &[
                        "rename",
                        "-b",
                        r,
                        &topic(50 + i),
                        &format!("renamed-{i}"),
                        "--json",
                    ],
                    None,
                )
                .0
            });
        }
        if wanted("move") {
            editing("move (page, ~12 links)", 5, |i| {
                call(&["move", "-b", r, &topic(60 + i), "moved/", "--json"], None).0
            });
        }
        if wanted("remove") {
            editing("remove", 5, |i| {
                let page = topic(70 + i);
                let hash = hash_of(&page);
                call(
                    &["remove", "-b", r, &page, "--expect", &hash, "--json"],
                    None,
                )
                .0
            });
        }
    }
}

fn main() {
    let filter = std::env::args().skip(1).find(|a| !a.starts_with('-'));
    println!("each cell: cold / warm time, pages the warm call parsed");
    println!(
        "{:<18}{}",
        "command",
        support::SIZES
            .iter()
            .map(|n| format!("{:>34}", format!("{n} topics")))
            .collect::<String>()
    );
    let bundles: Vec<_> = support::SIZES
        .iter()
        .map(|&n| support::Bundle::generate(n))
        .collect();
    for case in support::COMMANDS {
        if filter.as_ref().is_some_and(|f| !case.name.contains(f)) {
            continue;
        }
        let cells: String = bundles
            .iter()
            .map(|b| {
                let m = support::measure(case, &b.root, 5);
                format!(
                    "{:>34}",
                    format!(
                        "{:.1} / {:.1} ms, {} parsed",
                        m.cold.ms, m.warm.ms, m.warm.parsed
                    )
                )
            })
            .collect();
        println!("{:<18}{cells}", case.name);
    }
    println!(
        "\npages: {}",
        bundles
            .iter()
            .map(|b| b.pages.to_string())
            .collect::<Vec<_>>()
            .join(", ")
    );
    if let Some(last) = bundles.last() {
        other::run(&last.root, filter.as_ref());
    }
}
