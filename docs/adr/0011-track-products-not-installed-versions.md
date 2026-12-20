# Track Products, not the versions you have installed

Status: Accepted. ADR-0045 adds published releases and support lifecycle without changing this boundary.

The dashboard answers "what new vulnerabilities affect PHP, WordPress, Elementor…?". It does not answer "is my server running a vulnerable version?". Advisories store the affected version ranges exactly as the Sources give them, but the app does not model installed versions, servers or sites.

Every ecosystem writes version ranges differently (semver, Composer constraints, CPE ranges, WordPress plugin versions), and an inventory of assets is a different product. Because the ranges are stored, this can be added after the scale phase without fetching anything again.

## Security

Version ranges are stored and shown exactly as published, as escaped text; nothing in them is evaluated. See ADR-0022.
