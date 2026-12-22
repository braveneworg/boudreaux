# A restore under another name needs the names mapped

An archive from `mongodump` records each collection under the database it
came from. `mongorestore --uri=…/<database> --archive` does not move them
into the database the URI names: it restores only that database's own
collections from the archive, so when the names differ it restores none.
It still exits 0, and `pnpm run mongo:restore` prints "✅ Restore completed
successfully!" over mongorestore's own "0 document(s) restored".

On 2026-12-22 the rehearsal plan's restore of production into
`boudreaux-rehearsal` did exactly that, and the first `count` found every
collection empty. A dump of `boudreaux-e2e` restored the same way into a
probe database reproduced it; the same archive with the names mapped
restored all 474 documents.

Rules:

- To restore into another database, give a URI that names none and map the
  names: `--nsFrom='<source>.*' --nsTo='<target>.*'`.
- After any restore, compare the target's document count with the
  source's before using it. "Completed successfully" is not that check.
- Try a restore command on a test archive before writing it into a plan
  someone else runs.
