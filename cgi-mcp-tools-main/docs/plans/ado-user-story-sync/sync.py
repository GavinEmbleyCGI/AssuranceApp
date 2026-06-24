#!/usr/bin/env python3
"""
ADO Story Sync - Sync Azure DevOps user stories with local markdown files.

IMPORTANT: This script only works with stories that have been converted to markdown
in Azure DevOps. If a story's Description or Acceptance Criteria field is still HTML,
you must convert it manually in the ADO UI first (click "Convert to Markdown" button).

Usage:
    python sync.py pull 1044 1046      # Pull stories from ADO
    python sync.py push 1044           # Push story to ADO
    python sync.py push                # Push all local stories
    python sync.py list                # List local stories

    # Use a different folder:
    python sync.py -f docs/user-stories-review pull 1044
    python sync.py --folder docs/my-folder push

Configuration:
    Copy .env.example to .env and fill in your ADO credentials:
        AZUREDEVOPS_ORGANIZATION - ADO organization name
        AZUREDEVOPS_PAT - Personal Access Token
        AZUREDEVOPS_PROJECT - Project name
"""

import os
import re
import sys
import json
import html
import base64
import argparse
import subprocess
from pathlib import Path
from typing import Optional
from dataclasses import dataclass, field
from urllib.parse import quote

import requests
import yaml


# ============================================================================
# Terminal Colors
# ============================================================================

class Colors:
    """ANSI color codes for terminal output."""
    RED = '\033[91m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    BLUE = '\033[94m'
    RESET = '\033[0m'
    BOLD = '\033[1m'

    @staticmethod
    def enabled() -> bool:
        """Check if colors should be enabled (TTY and not disabled)."""
        return sys.stdout.isatty() and os.environ.get('NO_COLOR') is None


def red(text: str) -> str:
    """Return text in red if colors enabled."""
    if Colors.enabled():
        return f"{Colors.RED}{text}{Colors.RESET}"
    return text


def green(text: str) -> str:
    """Return text in green if colors enabled."""
    if Colors.enabled():
        return f"{Colors.GREEN}{text}{Colors.RESET}"
    return text


def yellow(text: str) -> str:
    """Return text in yellow if colors enabled."""
    if Colors.enabled():
        return f"{Colors.YELLOW}{text}{Colors.RESET}"
    return text


def blue(text: str) -> str:
    """Return text in blue if colors enabled."""
    if Colors.enabled():
        return f"{Colors.BLUE}{text}{Colors.RESET}"
    return text

# Configuration
SCRIPT_DIR = Path(__file__).parent
REPO_ROOT = SCRIPT_DIR.parent.parent  # tools/ado-user-story-sync -> tools -> repo root
DEFAULT_STORIES_DIR = REPO_ROOT / "docs" / "user-stories"

# Global stories directory (can be overridden via --folder)
STORIES_DIR = DEFAULT_STORIES_DIR

# Load from .env file or environment
def load_dotenv():
    """Load variables from .env file into environment."""
    env_path = SCRIPT_DIR / ".env"
    if env_path.exists():
        with open(env_path) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, _, value = line.partition('=')
                    key = key.strip()
                    value = value.strip().strip('"').strip("'")
                    if key and value:
                        os.environ.setdefault(key, value)


def load_config():
    """Load ADO configuration from .env file or environment variables."""
    # Load .env file first (doesn't override existing env vars)
    load_dotenv()

    org = os.environ.get("AZUREDEVOPS_ORGANIZATION")
    pat = os.environ.get("AZUREDEVOPS_PAT")
    project = os.environ.get("AZUREDEVOPS_PROJECT")

    if not all([org, pat, project]):
        env_path = SCRIPT_DIR / ".env"
        raise ValueError(
            f"Missing ADO configuration.\n"
            f"Create {env_path} with:\n"
            f"  AZUREDEVOPS_ORGANIZATION=your-org\n"
            f"  AZUREDEVOPS_PAT=your-pat\n"
            f"  AZUREDEVOPS_PROJECT=your-project\n"
            f"Or copy from .env.example"
        )

    return org, pat, project

ORG, PAT, PROJECT = load_config()
BASE_URL = f"https://dev.azure.com/{ORG}/{PROJECT}/_apis/wit/workitems"
API_VERSION = "7.1"


# ============================================================================
# Data Classes
# ============================================================================

@dataclass
class StoryMetadata:
    """YAML frontmatter data"""
    id: int
    title: str
    state: str
    url: str = ""
    assignedTo: str = ""
    storyPoints: Optional[int] = None
    parent: Optional[int] = None
    moscow: str = ""
    tags: list = field(default_factory=list)
    areaPath: str = ""
    lastSyncedRevision: int = 0


# ============================================================================
# Content Cleanup
# ============================================================================

def clean_html_entities(content: str) -> str:
    """Clean HTML entities from markdown content.

    ADO's markdown fields often contain HTML entities like &nbsp;, &amp;, &quot;
    even when the field is in markdown mode. This function converts them back
    to their readable characters.

    Args:
        content: Raw content from ADO

    Returns:
        Cleaned content with HTML entities decoded
    """
    if not content:
        return content

    # Use Python's html.unescape to handle all HTML entities
    # This handles &nbsp;, &amp;, &quot;, &lt;, &gt;, numeric entities like &#160;, etc.
    cleaned = html.unescape(content)

    # &nbsp; becomes \xa0 (non-breaking space) after unescape
    # Replace with regular space for cleaner markdown
    cleaned = cleaned.replace('\xa0', ' ')

    return cleaned


# ============================================================================
# ADO API
# ============================================================================

def get_auth_header():
    """Create Basic auth header for ADO API"""
    auth_str = f":{PAT}"
    auth_bytes = base64.b64encode(auth_str.encode()).decode()
    return {"Authorization": f"Basic {auth_bytes}"}


def fetch_work_item(work_item_id: int) -> dict:
    """Fetch a work item from ADO"""
    url = f"{BASE_URL}/{work_item_id}"
    params = {"api-version": API_VERSION, "$expand": "relations"}

    response = requests.get(url, headers=get_auth_header(), params=params)
    response.raise_for_status()
    return response.json()


def update_work_item(work_item_id: int, operations: list) -> dict:
    """Update a work item in ADO"""
    url = f"{BASE_URL}/{work_item_id}"
    params = {"api-version": API_VERSION}
    headers = {
        **get_auth_header(),
        "Content-Type": "application/json-patch+json"
    }

    response = requests.patch(url, headers=headers, params=params, json=operations)
    response.raise_for_status()
    return response.json()


# ============================================================================
# HTML Detection
# ============================================================================

def is_html_content(content: str) -> bool:
    """Detect if content is ADO HTML format (not markdown).

    ADO HTML fields typically contain:
    - <div>, <p> structural wrappers
    - <strong>, <em> for formatting (instead of ** and *)
    - <h1>-<h6> for headings (instead of # syntax)

    Markdown content may legitimately contain:
    - <span> for inline styling (e.g., colored text)
    - <br> for line breaks
    - style attributes on allowed inline elements

    Strategy: Check for structural HTML patterns that indicate the old
    ADO HTML format, but allow inline styling elements commonly used
    in markdown.
    """
    if not content or not content.strip():
        return False

    content = content.strip()

    # First, check for positive markdown indicators
    # If we see markdown syntax, it's likely markdown with some inline HTML
    markdown_indicators = [
        r'^#{1,6}\s+',           # Markdown headings at start of line
        r'\*\*[^*]+\*\*',        # Bold text with **
        r'^\s*[-*+]\s+',         # List items
        r'^\s*\d+\.\s+',         # Numbered lists
        r'\[.+?\]\(.+?\)',       # Markdown links
    ]

    has_markdown_syntax = False
    for pattern in markdown_indicators:
        if re.search(pattern, content, re.MULTILINE):
            has_markdown_syntax = True
            break

    # If content has clear markdown syntax, treat it as markdown
    # even if it contains some inline HTML for styling
    if has_markdown_syntax:
        return False

    # Structural HTML patterns that indicate ADO HTML format
    # These are used for document structure, not inline styling
    html_structural_indicators = [
        r'<div[^>]*>',           # <div> tags (structural wrapper)
        r'<p[^>]*>',             # <p> tags (paragraph wrapper)
        r'<h[1-6][^>]*>',        # HTML heading tags (instead of # syntax)
        r'<strong[^>]*>',        # <strong> tags (instead of **)
        r'<em[^>]*>',            # <em> tags (instead of *)
        r'<ul[^>]*>',            # HTML unordered lists (instead of - syntax)
        r'<ol[^>]*>',            # HTML ordered lists (instead of 1. syntax)
        r'<li[^>]*>',            # List items in HTML
    ]

    for pattern in html_structural_indicators:
        if re.search(pattern, content, re.IGNORECASE):
            return True

    return False


def check_field_formats(work_item: dict) -> tuple[bool, bool]:
    """Check if Description and Acceptance Criteria are HTML or markdown.

    Returns:
        tuple: (description_is_html, ac_is_html)
    """
    fields = work_item['fields']

    description = fields.get('System.Description', '')
    ac = fields.get('Microsoft.VSTS.Common.AcceptanceCriteria', '')

    return is_html_content(description), is_html_content(ac)


# ============================================================================
# Markdown Parsing (for local file structure)
# ============================================================================

def parse_markdown_sections(content: str) -> dict:
    """Parse markdown content into sections by headers.

    Returns dict mapping section names to their content.
    """
    sections = {}
    current_section = None
    current_content = []

    for line in content.split('\n'):
        # Match # or ## headers
        if line.startswith('# ') and not line.startswith('## '):
            if current_section:
                sections[current_section] = '\n'.join(current_content).strip()
            current_section = line[2:].strip()
            current_content = []
        elif line.startswith('## '):
            if current_section:
                sections[current_section] = '\n'.join(current_content).strip()
            current_section = line[3:].strip()
            current_content = []
        elif current_section is not None:
            current_content.append(line)

    if current_section:
        sections[current_section] = '\n'.join(current_content).strip()

    return sections


# ============================================================================
# File Operations
# ============================================================================

def story_to_markdown(work_item: dict) -> str:
    """Convert ADO work item to markdown file content.

    Assumes fields are already in markdown format (not HTML).
    """
    fields = work_item['fields']

    # Build ADO URL for quick access (URL-encode project name for spaces)
    ado_url = f"https://dev.azure.com/{ORG}/{quote(PROJECT, safe='')}/_workitems/edit/{work_item['id']}"

    # Extract metadata
    meta = StoryMetadata(
        id=work_item['id'],
        title=fields['System.Title'],
        state=fields['System.State'],
        url=ado_url,
        assignedTo=fields.get('System.AssignedTo', {}).get('displayName', ''),
        storyPoints=fields.get('Microsoft.VSTS.Scheduling.StoryPoints'),
        parent=fields.get('System.Parent'),
        moscow=fields.get('Custom.MoSCoW', ''),
        tags=fields.get('System.Tags', '').split(', ') if fields.get('System.Tags') else [],
        areaPath=fields.get('System.AreaPath', ''),
        lastSyncedRevision=work_item['rev']
    )

    # Build YAML frontmatter
    frontmatter = {
        'id': meta.id,
        'title': meta.title,
        'state': meta.state,
        'url': meta.url,
        'assignedTo': meta.assignedTo,
        'storyPoints': meta.storyPoints,
        'parent': meta.parent,
        'moscow': meta.moscow,
        'tags': meta.tags,
        'areaPath': meta.areaPath,
        'lastSyncedRevision': meta.lastSyncedRevision
    }

    # Get description and AC directly (they should be markdown)
    # Clean HTML entities that ADO sometimes leaves in markdown content
    description_md = clean_html_entities(fields.get('System.Description', '') or '')
    ac_md = clean_html_entities(fields.get('Microsoft.VSTS.Common.AcceptanceCriteria', '') or '')

    # Build markdown file
    md_parts = [
        '---',
        yaml.dump(frontmatter, default_flow_style=False, allow_unicode=True, sort_keys=False).strip(),
        '---',
        ''
    ]

    # Add description content with marker heading
    if description_md.strip():
        md_parts.append('# Description')
        md_parts.append('')
        md_parts.append(description_md.strip())
        md_parts.append('')

    # Add acceptance criteria
    if ac_md.strip():
        md_parts.append('---')
        md_parts.append('')
        md_parts.append('# Acceptance Criteria')
        md_parts.append('')
        md_parts.append(ac_md.strip())

    return '\n'.join(md_parts)


def markdown_to_story(md_content: str) -> tuple:
    """Parse markdown file to metadata and content.

    Returns:
        tuple: (metadata_dict, description_md, acceptance_criteria_md)
    """
    # Split frontmatter and content
    parts = md_content.split('---', 2)
    if len(parts) < 3:
        raise ValueError("Invalid markdown: missing YAML frontmatter")

    frontmatter = yaml.safe_load(parts[1])
    content = parts[2].strip()

    # Split at acceptance criteria divider
    ac_divider = '\n---\n\n# Acceptance Criteria'
    if ac_divider not in content:
        ac_divider = '\n---\n\n## Acceptance Criteria'  # fallback

    if ac_divider in content:
        description_md, ac_part = content.split(ac_divider, 1)
        # Remove the "# Acceptance Criteria" header from AC content
        ac_md = ac_part.strip()
        # Remove leading header if present
        if ac_md.startswith('# Acceptance Criteria'):
            ac_md = ac_md[len('# Acceptance Criteria'):].strip()
        elif ac_md.startswith('## Acceptance Criteria'):
            ac_md = ac_md[len('## Acceptance Criteria'):].strip()
    else:
        description_md = content
        ac_md = ''

    # Strip the "# Description" marker heading from description content
    description_md = description_md.strip()
    if description_md.startswith('# Description'):
        description_md = description_md[len('# Description'):].strip()

    return frontmatter, description_md, ac_md.strip()


def save_story(story_id: int, content: str):
    """Save story to markdown file"""
    STORIES_DIR.mkdir(parents=True, exist_ok=True)
    file_path = STORIES_DIR / f"{story_id}.md"
    file_path.write_text(content)
    return file_path


def load_story(story_id: int) -> str:
    """Load story from markdown file"""
    file_path = STORIES_DIR / f"{story_id}.md"
    if not file_path.exists():
        raise FileNotFoundError(f"Story file not found: {file_path}")
    return file_path.read_text()


def list_local_stories() -> list:
    """List all local story IDs"""
    if not STORIES_DIR.exists():
        return []

    stories = []
    for f in STORIES_DIR.glob("*.md"):
        try:
            story_id = int(f.stem)
            stories.append(story_id)
        except ValueError:
            continue

    return sorted(stories)


def git_commit_file(file_path: Path, message: str) -> bool:
    """Stage and commit a single file.

    Returns True if commit succeeded, False otherwise.
    """
    try:
        # Stage the file
        subprocess.run(
            ["git", "add", str(file_path)],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True
        )
        # Commit with message
        subprocess.run(
            ["git", "commit", "-m", message],
            cwd=REPO_ROOT,
            check=True,
            capture_output=True
        )
        return True
    except subprocess.CalledProcessError:
        return False


# ============================================================================
# Commands
# ============================================================================

def cmd_pull(story_ids: list, commit: bool = False):
    """Pull stories from ADO to local markdown.

    Only pulls stories where both Description and Acceptance Criteria
    are already in markdown format. Skips stories with HTML fields.

    If no IDs specified, refreshes all existing local stories.
    """
    if not story_ids:
        story_ids = list_local_stories()
        if not story_ids:
            print("No story IDs specified and no existing stories in folder.")
            print("Usage: sync.py pull 1044 1046 ...")
            return
        print(f"Refreshing {len(story_ids)} existing stories from ADO...")
    else:
        print(f"Pulling {len(story_ids)} stories from ADO...")
    print("(Only markdown fields are supported - HTML fields must be converted in ADO first)")
    print()

    success = 0
    failed = 0
    skipped_html = 0
    failure_details = []

    for story_id in story_ids:
        try:
            print(f"  Fetching {blue(f'#{story_id}')}...", end=" ")
            work_item = fetch_work_item(story_id)

            # Check if fields are HTML
            desc_is_html, ac_is_html = check_field_formats(work_item)

            if desc_is_html or ac_is_html:
                html_fields = []
                if desc_is_html:
                    html_fields.append("Description")
                if ac_is_html:
                    html_fields.append("Acceptance Criteria")

                print(red(f"⚠ SKIPPED - {', '.join(html_fields)} is still HTML"))
                print(red(f"           → Convert to markdown in ADO UI first"))
                failure_details.append((story_id, [f"{', '.join(html_fields)} is HTML - convert in ADO first"]))
                skipped_html += 1
                continue

            # Fields are markdown - save directly
            md_content = story_to_markdown(work_item)
            file_path = save_story(story_id, md_content)
            rev = work_item['rev']
            print(green(f"✓ Saved to {file_path.relative_to(REPO_ROOT)} (rev {rev})"), end="")

            # Commit if requested
            if commit:
                commit_msg = f"Pull user story #{story_id} from ADO (rev {rev})"
                if git_commit_file(file_path, commit_msg):
                    print(green(" [committed]"))
                else:
                    print(yellow(" [commit failed]"))
            else:
                print()

            success += 1

        except requests.HTTPError as e:
            print(red(f"✗ HTTP Error: {e.response.status_code}"))
            failure_details.append((story_id, [f"HTTP {e.response.status_code}"]))
            failed += 1
        except Exception as e:
            print(red(f"✗ Error: {e}"))
            failure_details.append((story_id, [str(e)]))
            failed += 1

    # Print summary
    print()
    if skipped_html > 0 or failed > 0:
        summary_parts = [f"{success} succeeded"]
        if skipped_html > 0:
            summary_parts.append(red(f"{skipped_html} skipped (HTML)"))
        else:
            summary_parts.append(f"{skipped_html} skipped (HTML)")
        if failed > 0:
            summary_parts.append(red(f"{failed} failed"))
        else:
            summary_parts.append(f"{failed} failed")
        print(f"Summary: {', '.join(summary_parts)}")
    else:
        print(green(f"Summary: {success} succeeded, {skipped_html} skipped (HTML), {failed} failed"))

    if skipped_html > 0:
        print()
        print("To convert HTML fields to markdown in ADO:")
        print("  1. Open the work item in Azure DevOps")
        print("  2. Click in the Description or Acceptance Criteria field")
        print("  3. Click the 'Convert to Markdown' button in the toolbar")
        print("  4. Repeat for each field, then re-run this pull command")


def cmd_push(story_ids: list):
    """Push local markdown to ADO.

    Only pushes to fields that are already markdown in ADO.
    Skips fields that are still HTML to avoid data corruption.
    """
    if not story_ids:
        story_ids = list_local_stories()
        if not story_ids:
            print("No local stories found")
            return

    print(f"Pushing {len(story_ids)} stories to ADO...")
    print("(Only pushes to markdown fields - HTML fields are skipped)")
    print()

    success = 0
    partial = 0
    failed = 0

    for story_id in story_ids:
        try:
            print(f"  Pushing {blue(f'#{story_id}')}...", end=" ")

            # First, fetch current work item to check field formats
            work_item = fetch_work_item(story_id)
            desc_is_html, ac_is_html = check_field_formats(work_item)

            # Load and parse local markdown
            md_content = load_story(story_id)
            meta, desc_md, ac_md = markdown_to_story(md_content)

            # Build patch operations only for markdown fields
            operations = [
                {"op": "replace", "path": "/fields/System.Title", "value": meta['title']},
            ]

            skipped_fields = []

            if desc_is_html:
                skipped_fields.append("Description")
            else:
                operations.append({
                    "op": "replace",
                    "path": "/fields/System.Description",
                    "value": desc_md
                })

            if ac_is_html:
                skipped_fields.append("Acceptance Criteria")
            elif ac_md:
                operations.append({
                    "op": "replace",
                    "path": "/fields/Microsoft.VSTS.Common.AcceptanceCriteria",
                    "value": ac_md
                })

            # Update ADO
            result = update_work_item(story_id, operations)
            new_rev = result['rev']
            old_rev = meta.get('lastSyncedRevision', 0)

            # Update local file with new revision
            md_content = md_content.replace(
                f"lastSyncedRevision: {old_rev}",
                f"lastSyncedRevision: {new_rev}"
            )
            save_story(story_id, md_content)

            if skipped_fields:
                print(yellow(f"⚠ Partial (rev {old_rev} → {new_rev}) - skipped HTML: {', '.join(skipped_fields)}"))
                partial += 1
            else:
                print(green(f"✓ Updated (rev {old_rev} → {new_rev})"))
                success += 1

        except FileNotFoundError as e:
            print(red(f"✗ {e}"))
            failed += 1
        except requests.HTTPError as e:
            print(red(f"✗ HTTP Error: {e.response.status_code} - {e.response.text[:200]}"))
            failed += 1
        except Exception as e:
            print(red(f"✗ Error: {e}"))
            failed += 1

    print()
    if partial > 0 or failed > 0:
        summary_parts = [f"{success} full"]
        if partial > 0:
            summary_parts.append(yellow(f"{partial} partial (HTML skipped)"))
        else:
            summary_parts.append(f"{partial} partial (HTML skipped)")
        if failed > 0:
            summary_parts.append(red(f"{failed} failed"))
        else:
            summary_parts.append(f"{failed} failed")
        print(f"Summary: {', '.join(summary_parts)}")
    else:
        print(green(f"Summary: {success} full, {partial} partial (HTML skipped), {failed} failed"))

    if partial > 0:
        print()
        print("Some fields were skipped because they're still HTML in ADO.")
        print("Convert them to markdown in ADO, then pull and push again.")


def cmd_list():
    """List local stories"""
    stories = list_local_stories()
    if not stories:
        print("No local stories found")
        return

    print(f"Found {len(stories)} local stories:")
    for story_id in stories:
        try:
            md_content = load_story(story_id)
            parts = md_content.split('---', 2)
            meta = yaml.safe_load(parts[1])
            print(f"  {blue(f'#{story_id}')}: {meta.get('title', 'Unknown')} [{meta.get('state', 'Unknown')}]")
        except Exception:
            print(f"  {blue(f'#{story_id}')}: (error reading file)")


def cmd_check(story_ids: list):
    """Check which stories have HTML vs markdown fields."""
    if not story_ids:
        print("Usage: python ado-story-sync.py check 1044 1046 ...")
        return

    print(f"Checking {len(story_ids)} stories for HTML vs markdown fields...")
    print()

    html_stories = []
    markdown_stories = []

    for story_id in story_ids:
        try:
            print(f"  {blue(f'#{story_id}')}: ", end="")
            work_item = fetch_work_item(story_id)
            desc_is_html, ac_is_html = check_field_formats(work_item)

            if desc_is_html or ac_is_html:
                fields = []
                if desc_is_html:
                    fields.append("Description=HTML")
                else:
                    fields.append("Description=MD")
                if ac_is_html:
                    fields.append("AC=HTML")
                else:
                    fields.append("AC=MD")
                print(red(f"⚠ {', '.join(fields)}"))
                html_stories.append(story_id)
            else:
                print(green("✓ Both fields are markdown"))
                markdown_stories.append(story_id)

        except requests.HTTPError as e:
            print(red(f"✗ HTTP Error: {e.response.status_code}"))
        except Exception as e:
            print(red(f"✗ Error: {e}"))

    print()
    if html_stories:
        print(f"Summary: {len(markdown_stories)} ready, {red(f'{len(html_stories)} need conversion')}")
    else:
        print(green(f"Summary: {len(markdown_stories)} ready, {len(html_stories)} need conversion"))

    if html_stories:
        print()
        print("Stories needing HTML→Markdown conversion in ADO:")
        for sid in html_stories:
            print(f"  https://dev.azure.com/{ORG}/{quote(PROJECT, safe='')}/_workitems/edit/{sid}")


def main():
    global STORIES_DIR

    parser = argparse.ArgumentParser(
        description="Sync ADO user stories with local markdown files (markdown-only)"
    )

    # Global folder argument
    parser.add_argument(
        "-f", "--folder",
        type=str,
        help="Folder for story files (default: docs/user-stories). Can be absolute or relative to repo root."
    )

    subparsers = parser.add_subparsers(dest="command", help="Commands")

    # Pull command
    pull_parser = subparsers.add_parser("pull", help="Pull stories from ADO (markdown only)")
    pull_parser.add_argument("ids", nargs="*", type=int, help="Story IDs to pull (refreshes existing files if not specified)")
    pull_parser.add_argument("-c", "--commit", action="store_true", help="Commit each pulled file immediately (creates backup before edits)")

    # Push command
    push_parser = subparsers.add_parser("push", help="Push stories to ADO (markdown only)")
    push_parser.add_argument("ids", nargs="*", type=int, help="Story IDs to push (all if not specified)")

    # List command
    subparsers.add_parser("list", help="List local stories")

    # Check command
    check_parser = subparsers.add_parser("check", help="Check if stories have HTML or markdown fields")
    check_parser.add_argument("ids", nargs="+", type=int, help="Story IDs to check")

    args = parser.parse_args()

    # Set custom folder if specified
    if args.folder:
        folder_path = Path(args.folder)
        if folder_path.is_absolute():
            STORIES_DIR = folder_path
        else:
            STORIES_DIR = REPO_ROOT / folder_path
        print(f"Using folder: {STORIES_DIR.relative_to(REPO_ROOT)}")
        print()

    if args.command == "pull":
        cmd_pull(args.ids, commit=args.commit)
    elif args.command == "push":
        cmd_push(args.ids)
    elif args.command == "list":
        cmd_list()
    elif args.command == "check":
        cmd_check(args.ids)
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
