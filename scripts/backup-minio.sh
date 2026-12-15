#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_DIR="${1:-$ROOT_DIR/backups/minio}"
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"

compose_root="$ROOT_DIR"
mount_path="$OUTPUT_DIR"
if command -v cygpath >/dev/null 2>&1; then
  compose_root="$(cygpath -am "$ROOT_DIR")"
  mount_path="$(cygpath -am "$OUTPUT_DIR")"
fi

compose=(
  docker compose
  --env-file "$compose_root/deploy/.env.production"
)
if [[ -f "$ROOT_DIR/deploy/.env.tunnel" ]]; then
  compose+=(--env-file "$compose_root/deploy/.env.tunnel")
fi
compose+=(
  -f "$compose_root/docker-compose.yml"
  -f "$compose_root/compose.production.yaml"
)

"${compose[@]}" ps --status running minio >/dev/null

MSYS_NO_PATHCONV=1 "${compose[@]}" run --rm --no-deps \
  -v "$mount_path:/backup" \
  --entrypoint /bin/sh minio-init \
  -ec '
    mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
    for bucket in avatars courses cohorts materials vouchers deliverables; do
      mkdir -p "/backup/$bucket"
      mc --quiet mirror --overwrite "local/$bucket" "/backup/$bucket"
    done
  '

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
manifest="$OUTPUT_DIR/manifest-$stamp.txt"
hashes="$OUTPUT_DIR/manifest-$stamp.sha256"
buckets=(avatars courses cohorts materials vouchers deliverables)

# Publish the manifest only after mirroring and hashing have finished successfully.
(
  cd "$OUTPUT_DIR"
  find "${buckets[@]}" -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum --
) > "$hashes.partial"
if [[ ! -s "$hashes.partial" ]]; then
  echo 'El respaldo de MinIO no contiene objetos en los buckets' >&2
  exit 1
fi
mv -- "$hashes.partial" "$hashes"
{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "format=2"
  for bucket in "${buckets[@]}"; do
    printf '%s=' "$bucket"
    find "$OUTPUT_DIR/$bucket" -type f -printf '.' | wc -c | tr -d ' '
  done
} > "$manifest.partial"
mv -- "$manifest.partial" "$manifest"

bash "$ROOT_DIR/scripts/verify-minio-backup.sh" "$OUTPUT_DIR"
echo "Backup MinIO creado en $OUTPUT_DIR"
