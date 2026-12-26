#!/usr/bin/env bash
set -Eeuo pipefail

: "${MONGODB_URI:?Set MONGODB_URI to the source Atlas/replica-set URI}"
: "${MONGODB_RESTORE_URI:?Set MONGODB_RESTORE_URI to a separate disposable restore target}"
: "${MONGODB_SOURCE_DB:?Set MONGODB_SOURCE_DB to the source database name}"
: "${MONGODB_RESTORE_DB:?Set MONGODB_RESTORE_DB to a fresh restore database name}"

if [[ "$MONGODB_SOURCE_DB" == "$MONGODB_RESTORE_DB" ]]; then
  echo "Refusing restore drill: source and restore database names must differ." >&2
  exit 2
fi

command -v mongodump >/dev/null || { echo "mongodump is required (MongoDB Database Tools)." >&2; exit 2; }
command -v mongorestore >/dev/null || { echo "mongorestore is required (MongoDB Database Tools)." >&2; exit 2; }
command -v mongosh >/dev/null || { echo "mongosh is required to verify the restored database." >&2; exit 2; }

# Never let mongorestore merge into or overwrite an existing restore target.
echo "Checking that the restore target database is empty..."
mongosh "$MONGODB_RESTORE_URI" --quiet --eval "
  const target = db.getSiblingDB('$MONGODB_RESTORE_DB');
  const collections = target.getCollectionNames();
  if (collections.length > 0) {
    print('Restore preflight failed: target database is not empty.');
    quit(2);
  }
  print('Restore target is empty.');
"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup_dir="${BACKUP_DIR:-./backups}"
archive="$backup_dir/service-booking-$timestamp.archive.gz"
mkdir -p "$backup_dir"
umask 077

echo "Creating compressed backup archive..."
mongodump --uri="$MONGODB_URI" --db="$MONGODB_SOURCE_DB" --archive="$archive" --gzip

echo "Restoring into the separate target database: $MONGODB_RESTORE_DB"
mongorestore --uri="$MONGODB_RESTORE_URI" --archive="$archive" --gzip \
  --nsFrom="$MONGODB_SOURCE_DB.*" --nsTo="$MONGODB_RESTORE_DB.*" --stopOnError

echo "Verifying restored collections and document counts..."
mongosh "$MONGODB_RESTORE_URI" --quiet --eval "
  const dbName = '$MONGODB_RESTORE_DB';
  const target = db.getSiblingDB(dbName);
  const collections = target.getCollectionNames();
  if (collections.length === 0) {
    print('Restore verification failed: no collections found.');
    quit(1);
  }
  let total = 0;
  for (const name of collections) {
    const count = target.getCollection(name).countDocuments({});
    print(name + ': ' + count);
    total += count;
  }
  if (total === 0) {
    print('Restore verification failed: no documents found.');
    quit(1);
  }
  print('Restore verification passed. Collections=' + collections.length + ', documents=' + total);
"

echo "Backup archive: $archive"
echo "Keep this archive encrypted and outside the repository. Do not commit backups."
