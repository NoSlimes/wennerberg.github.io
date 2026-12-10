#!/usr/bin/env python3
"""Index data/projects/*.md into data/projects.yml (cards + section texts from
data/sections.yml), index data/experience/*.md into data/experiences.yml for the
sidebar, and write sitemap.xml from both.

Source of truth: the .md frontmatter. Run locally or via .github/workflows/content.yml.
"order" sets sort order (lowest first) and is stripped from output.
A project's id is its file name. Empty card fields fall back to the page's own.
Content is checked first (see check_content); any problem stops the build,
and with it the deploy.
"""

import re
from pathlib import Path
from xml.sax.saxutils import escape

import yaml

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SITE_URL = "https://wennerberg.dev"
# Fixed pages; projects and experiences are added from the data
SITEMAP_PAGES = ["/", "/about.html", "/resume.html"]
HEADER = (
    "# GENERATED FILE – do not edit.\n"
    "# Source: {source}. Built by scripts/combine_projects.py\n"
)


def ordered(items):
    def sort_key(pair):
        name, obj = pair
        try:
            order = float(obj.get("order", 9999))
        except (TypeError, ValueError):
            order = 9999
        return (order, name)

    return [obj for _, obj in sorted(items, key=sort_key)]


def main():
    check_content()
    summaries = build_project_summaries()
    with open(DATA / "sections.yml", encoding="utf-8") as fh:
        meta = yaml.safe_load(fh) or {}
    sections = {
        row["section"]: row.get("text", "")
        for row in meta.get("sections", [])
        if row.get("section")
    }
    out = DATA / "projects.yml"
    with open(out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(HEADER.format(source="data/projects/*.md + data/sections.yml"))
        yaml.safe_dump(
            {"sectionDescriptions": sections, "summaries": summaries},
            fh,
            allow_unicode=True,
            width=1000,
            sort_keys=False,
            default_flow_style=False,
        )
    print(f"projects.yml: {len(summaries)} summaries, {len(sections)} sections")

    experiences = build_experiences()
    build_sitemap(summaries, experiences)


def card_summary(path, meta):
    """Card fields for the front page, in the shape the site's scripts read."""
    card = meta.get("card") or {}

    def pick(card_key, page_key):
        value = card.get(card_key)
        return value if value not in (None, "", []) else meta.get(page_key)

    summary = {
        "order": meta.get("order", 9999),
        "id": path.stem,
        "title": pick("title", "projectName"),
        "navTitle": meta.get("navTitle"),
        "section": meta.get("section"),
        "projectType": pick("type", "projectType"),
        "flairs": pick("flairs", "flairs"),
        "description": card.get("description"),
        "imageSrc": pick("image", "heroImage"),
        "imageCaption": card.get("imageCaption"),
        "cardVideoUrl": pick("videoUrl", "heroVideoUrl"),
        "duration": card.get("duration"),
        "teamSize": card.get("teamSize"),
        "status": card.get("status"),
        "detailPageUrl": f"/project.html?id={path.stem}",
        "links": meta.get("links"),
        "highlighted": meta.get("highlighted"),
        "hidden": meta.get("hidden"),
        "locked": meta.get("locked"),
        "stub": meta.get("stub"),
    }
    return {k: v for k, v in summary.items() if v is not None}


def build_project_summaries():
    items = [
        (path.name, card_summary(path, read_frontmatter(path)))
        for path in sorted((DATA / "projects").glob("*.md"))
    ]
    return [{k: v for k, v in item.items() if k != "order"} for item in ordered(items)]


def read_frontmatter(path):
    text = path.read_text(encoding="utf-8")
    parts = text.split("---", 2)
    if len(parts) < 3 or parts[0].strip():
        return {}
    return yaml.safe_load(parts[1]) or {}


# Local media: "/assets/..." in frontmatter values and markdown/HTML in bodies
ASSET_IN_TEXT = re.compile(r"""(?<![\w/.])/?assets/[^\s)'"<>]+""")
ID_PATTERN = re.compile(r"^[a-z0-9_-]+$")


def check_content():
    """Stop the build (non-zero exit, nothing written) on content mistakes that
    would otherwise only show up as broken things on the live site."""
    problems = []
    sections = {
        row.get("section")
        for row in (yaml.safe_load((DATA / "sections.yml").read_text(encoding="utf-8")) or {}).get("sections", [])
    }
    flair_spellings = {}  # lowercased -> {spelling: [files]}

    def check_assets(rel, text):
        for ref in sorted(set(ASSET_IN_TEXT.findall(text))):
            if not ref.startswith("/"):
                problems.append(f"{rel}: '{ref}' needs a leading / (it breaks on some pages)")
            elif not (ROOT / ref.lstrip("/")).is_file():
                problems.append(f"{rel}: '{ref}' does not exist")

    def note_flairs(rel, flairs):
        for flair in flairs or []:
            name = str(flair).strip()
            flair_spellings.setdefault(name.lower(), {}).setdefault(name, []).append(rel)

    files = sorted((DATA / "projects").glob("*.md")) + sorted((DATA / "experience").glob("*.md"))
    for path in files + [DATA / "about.md"]:
        rel = path.relative_to(ROOT).as_posix()
        text = path.read_text(encoding="utf-8")
        parts = text.split("---", 2)
        if len(parts) < 3 or parts[0].strip():
            problems.append(f"{rel}: missing --- frontmatter at the top")
            continue
        try:
            meta = yaml.safe_load(parts[1]) or {}
        except yaml.YAMLError as err:
            problems.append(f"{rel}: frontmatter is not valid YAML ({err})")
            continue
        check_assets(rel, text)
        if path.parent.name not in ("projects", "experience"):
            continue

        if not ID_PATTERN.match(path.stem):
            problems.append(f"{rel}: file name must be lowercase letters, digits, - or _ (it is the page's id)")
        note_flairs(rel, meta.get("flairs"))
        highlights = meta.get("highlights") or []
        if not isinstance(highlights, list) or not all(isinstance(h, str) for h in highlights):
            problems.append(f"{rel}: highlights must be a list of plain text (a ': ' inside a highlight needs quotes)")
        if path.parent.name == "projects":
            if meta.get("id") and meta["id"] != path.stem:
                problems.append(f"{rel}: id '{meta['id']}' must match the file name")
            if not meta.get("projectName"):
                problems.append(f"{rel}: projectName is empty")
            section = meta.get("section")
            if section and section not in sections:
                problems.append(f"{rel}: section '{section}' is not in data/sections.yml")
            note_flairs(rel, (meta.get("card") or {}).get("flairs"))
        else:
            if not meta.get("experienceName"):
                problems.append(f"{rel}: experienceName is empty")
            points = (meta.get("card") or {}).get("points") or []
            if not isinstance(points, list) or not all(isinstance(p, str) for p in points):
                problems.append(f"{rel}: card.points must be a list of plain text (a ': ' inside a point needs quotes)")
            elif len(points) > 3:
                problems.append(f"{rel}: card.points has {len(points)} points; keep it to 1-3")

    for spellings in flair_spellings.values():
        if len(spellings) > 1:
            listed = "; ".join(f"'{name}' in {', '.join(sorted(set(where)))}" for name, where in spellings.items())
            problems.append(f"flair spelled differently: {listed}")

    if problems:
        print("Content check failed:")
        for problem in problems:
            print(f"  - {problem}")
        raise SystemExit(1)
    print(f"content check: {len(files)} pages ok")


def build_experiences():
    """Index data/experience/*.md for the sidebar and the home page's experience
    cards (the browser can't list folders)."""
    items = []
    for path in sorted((DATA / "experience").glob("*.md")):
        meta = read_frontmatter(path)
        card = meta.get("card") or {}
        item = {
            "order": meta.get("order", 9999),
            "id": path.stem,
            "navTitle": meta.get("navTitle") or meta.get("experienceName") or path.stem,
            "hidden": meta.get("hidden") is True,
            "locked": meta.get("locked") is True,
        }
        # Home page card (optional): name, role, dates and 1-3 short points
        if card:
            item.update({k: v for k, v in {
                "title": card.get("title") or meta.get("experienceName"),
                "role": card.get("role"),
                "dates": card.get("dates"),
                "points": card.get("points"),
                "detailPageUrl": f"/experience.html?id={path.stem}",
            }.items() if v})
        items.append((path.name, item))
    experiences = [
        {k: v for k, v in item.items() if k != "order"}
        for item in ordered(items)
    ]
    out = DATA / "experiences.yml"
    with open(out, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(HEADER.format(source="data/experience/"))
        yaml.safe_dump(
            {"experiences": experiences},
            fh,
            allow_unicode=True,
            width=1000,
            sort_keys=False,
            default_flow_style=False,
        )
    print(f"experiences.yml: {len(experiences)} experiences")
    return experiences


def build_sitemap(projects, experiences):
    """Fixed pages plus every project and experience that isn't hidden or locked."""
    def visible(item):
        return item.get("hidden") is not True and item.get("locked") is not True

    paths = list(SITEMAP_PAGES)
    paths += [f"/experience.html?id={e['id']}" for e in experiences if visible(e)]
    paths += [f"/project.html?id={p['id']}" for p in projects if visible(p) and p.get("id")]

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        "<!-- GENERATED FILE – do not edit. Built by scripts/combine_projects.py;",
        "     hidden and locked projects and experiences are left out. -->",
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    lines += [f"  <url><loc>{escape(SITE_URL + path)}</loc></url>" for path in paths]
    lines.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"sitemap.xml: {len(paths)} urls")


if __name__ == "__main__":
    main()
