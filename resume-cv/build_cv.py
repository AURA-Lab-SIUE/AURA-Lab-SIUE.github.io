"""Render the public CV, and the SIUE CV when given its extra sections.

    python build_cv.py                       # Leith_CV.pdf, the public CV
    python build_cv.py internal SECTIONS.md  # Leith_CV_internal.pdf, for SIUE
    python build_cv.py both SECTIONS.md

CV.md is the public CV, whole. This repository is public, so CV.md holds only
what the public CV prints. The SIUE CV (annual review, dossier) adds sections
from a second markdown file that is kept outside the repository, with the other
employment documents. Its PDF is written beside that file, never here.

The second file holds only the extra sections. Each one starts with a line that
names the CV.md heading it goes in front of:

    <!-- INSERT BEFORE: ### Internal Funding -->

Everything else has one source, CV.md, so the two CVs cannot drift apart. The
build stops if a named heading is missing or repeated, if the second file is
inside the repository, or if CV.md holds a section that belongs in it.
test/cv-public-source.test.ts makes the same check on CV.md.
"""
import os
import re
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

INSERT = re.compile(r"^<!-- INSERT BEFORE: (#+ .+?) -->[ \t]*\n", re.MULTILINE)

# Keep in step with test/cv-public-source.test.ts.
NOT_PUBLIC = re.compile(
    r"INTERNAL-ONLY|INSERT BEFORE:|under review|in submission|work in progress"
    r"|not (?:awarded|accepted|funded)|unfunded|declined|withdrawn|rejected"
    r"|revise and resubmit|R&R|\(in review\)|submitted (?:to\b|\d{4})"
    r"|^#.*\b(?:submitted|pending|in review)\b",
    re.IGNORECASE | re.MULTILINE,
)

PANDOC = [
    "pandoc", "-f", "markdown+autolink_bare_uris", "-o", None, "--pdf-engine=xelatex",
    "--include-in-header=cv-header.tex",
    "--lua-filter=cv.lua",
    "-V", "geometry:margin=0.75in",
    "-V", "fontsize=10.5pt",
    "-V", "lang=en-US",
]


def render(src_md, out_pdf):
    cmd = list(PANDOC)
    cmd[cmd.index(None)] = out_pdf
    cmd.insert(1, src_md)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit("pandoc failed for %s:\n%s" % (out_pdf, r.stderr[-2000:]))
    print("wrote %s" % out_pdf)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def check_public(source):
    hit = NOT_PUBLIC.search(source)
    if hit:
        line = source.count("\n", 0, hit.start()) + 1
        sys.exit("CV.md line %d has %r. This repository is public: move that "
                 "section to the file kept outside it." % (line, hit.group(0)))


def merge(source, extra):
    """CV.md with each extra section placed in front of the heading it names."""
    parts = INSERT.split(extra)
    if parts[0].strip() or len(parts) < 3:
        sys.exit("the sections file must start with an INSERT BEFORE line")
    for heading, body in zip(parts[1::2], parts[2::2]):
        at = [m.start() for m in re.finditer("^%s$" % re.escape(heading), source, re.MULTILINE)]
        if len(at) != 1:
            sys.exit("CV.md has %d headings that read %r; need exactly 1" % (len(at), heading))
        if "insert before" in body.lower():
            sys.exit("the section for %r has a second, mistyped INSERT BEFORE line" % heading)
        source = source[:at[0]] + body.strip("\n") + "\n\n" + source[at[0]:]
    return source


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "external"
    if which not in ("external", "internal", "both") or (which != "external") != (len(sys.argv) == 3):
        sys.exit(__doc__)
    sections = os.path.realpath(sys.argv[2]) if which != "external" else None
    os.chdir(HERE)

    source = read("CV.md")
    check_public(source)

    if sections:
        if (sections + os.sep).lower().startswith(os.path.realpath(REPO).lower() + os.sep):
            sys.exit("keep the sections file outside this repository: it is public")
        with tempfile.TemporaryDirectory() as tmp:
            merged = os.path.join(tmp, "CV_internal.md")
            with open(merged, "w", encoding="utf-8", newline="\n") as f:
                f.write(merge(source, read(sections)))
            render(merged, os.path.join(os.path.dirname(sections), "Leith_CV_internal.pdf"))

    if which in ("both", "external"):
        render("CV.md", "Leith_CV.pdf")


if __name__ == "__main__":
    main()
