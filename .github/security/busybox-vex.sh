#!/usr/bin/env bash
# CVE-2026-157324 only affects BusyBox httpd's CGI handling.
# Evidence: https://github.com/BPCE/apiora-studio/actions/runs/52783226970
set -euo pipefail

products="$RUNNER_TEMP/busybox-products.jsonl"
: > "$products"
for repo in "$BACKEND_IMAGE" "$LINTER_IMAGE" "$FRONTEND_IMAGE" "$DOCS_IMAGE"; do
  case "$repo" in
    ghcr.io/bpce/apiora-studio-backend|ghcr.io/bpce/apiora-studio-linter)
      version=1.38.0-r13
      distro=3.25.1 ;;
    ghcr.io/bpce/apiora-studio-frontend|ghcr.io/bpce/apiora-studio-docs)
      version=1.37.0-r35
      distro=3.24.4 ;;
    *) exit 1 ;;
  esac
  image="$repo:$IMAGE_TAG"
  id=$(docker image inspect --format '{{.Id}}' "$image")
  echo "$image $id"
  applets=$(docker run --rm --network none --read-only --cap-drop ALL \
    --security-opt no-new-privileges --entrypoint /bin/busybox "$id" --list)
  # A failed or unrecognizable probe must never produce a VEX document.
  grep -Fxq sh <<< "$applets"
  if grep -Fxq httpd <<< "$applets"; then
    echo "BusyBox httpd present. Keep the finding."
    continue
  fi
  echo "BusyBox httpd absent"
  jq -n --arg repo "$repo" --arg tag "$IMAGE_TAG" --arg version "$version" --arg distro "$distro" '
    {
      "@id": ("pkg:oci/" + ($repo | split("/") | last) + "?repository_url=" + $repo + "&tag=" + $tag),
      subcomponents: ["busybox", "busybox-binsh", "ssl_client"] | map({
        "@id": ("pkg:apk/alpine/" + . + "@" + $version + "?arch=x86_64&distro=alpine-" + $distro +
          (if . == "busybox" then "" else "&upstream=busybox" end))
      })
    }' >> "$products"
done

if [[ -s $products ]]; then
  vex="$RUNNER_TEMP/busybox.openvex.json"
  jq -s --arg run "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT" '
    {
      "@context": "https://openvex.dev/ns/v0.2.0",
      "@id": ($run + "#CVE-2026-157324"),
      author: "Apiora Studio CI",
      timestamp: (now | todateiso8601),
      version: 1,
      statements: [{
        vulnerability: {name: "CVE-2026-157324"},
        products: .,
        status: "not_affected",
        justification: "vulnerable_code_not_present",
        impact_statement: "The compiled BusyBox applet list excludes httpd. Its CGI handler is absent."
      }]
    }' "$products" > "$vex"
  cat "$vex"
  printf 'document=%s\n' "$vex" >> "$GITHUB_OUTPUT"
fi
