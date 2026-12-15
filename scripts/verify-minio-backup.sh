#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${1:?Uso: scripts/verify-minio-backup.sh /ruta/al/backup-minio}"
if [[ ! -d "$BACKUP_DIR" ]]; then
  echo "No existe el directorio de backup: $BACKUP_DIR" >&2
  exit 1
fi

fail() {
  echo "$*" >&2
  exit 1
}

cd "$BACKUP_DIR"
shopt -s nullglob
manifests=(manifest-*.txt)
((${#manifests[@]} > 0)) || fail 'Falta el manifiesto de respaldo. Si es una copia antigua sin manifiesto, verifica con una restauración de prueba.'
manifest="${manifests[-1]}"
buckets=(avatars courses cohorts materials vouchers deliverables)
file_count=0

for bucket in "${buckets[@]}"; do
  [[ -d "$bucket" ]] || fail "Falta el bucket $bucket en el backup"
  expected="$(sed -n "s/^$bucket=//p" "$manifest")"
  [[ "$expected" =~ ^(0|[1-9][0-9]*)$ ]] || fail "Conteo inválido o ausente para $bucket en $manifest"
  actual="$(find "$bucket" -type f -printf '.' | wc -c | tr -d ' ')"
  [[ "$actual" == "$expected" ]] || fail "El bucket $bucket contiene $actual objetos; se esperaban $expected"
  file_count=$((file_count + actual))
done

((file_count > 0)) || fail 'El backup MinIO no contiene archivos en los buckets'

hashes="${manifest%.txt}.sha256"
if grep -qx 'format=2' "$manifest" || [[ -f "$hashes" ]]; then
  [[ -f "$hashes" ]] || fail "Falta el archivo de sumas $hashes"
  if ! find "${buckets[@]}" -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum -- | cmp -s -- "$hashes" -; then
    fail 'Las sumas SHA-256 del backup MinIO no coinciden con el manifiesto'
  fi
  echo "Backup MinIO válido: $file_count objetos verificados con SHA-256"
else
  echo "Backup MinIO histórico: $file_count objetos coinciden con el manifiesto. Verifica el contenido con una restauración de prueba."
fi
