# Scripts

Utility scripts for local development and stress testing.

## Large Petstore OpenAPI fixture

`generate-petstore-large.py` builds a Petstore-style OpenAPI 3.0 YAML with **more than 10 000 lines**, useful for testing large contract import and editor load.

### Generate

Requires Python 3:

```bash
python3 scripts/generate-petstore-large.py
```

This writes `scripts/petstore-large-10k.yaml` (about 2 MB / ~82 000 lines).

That output file is **gitignored** — keep only the generator in the repo and regenerate locally when needed.

### Use

1. Generate the YAML with the command above.
2. In Apiora Studio, open **Import OpenAPI** and select `scripts/petstore-large-10k.yaml`.
3. Confirm import and project load complete without `request entity too large` or an empty orphan project.
