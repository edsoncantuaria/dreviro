# Decisions

- React + Vite + TypeScript front-end; Hono on Node; `node:sqlite` storage.
- `.mdb`/`.accdb` parsing on the server with `mdb-reader` (MIT), covering
  Jet 3 through ACE 17. Encrypted files accept an optional password at import.
- Imported rows live in a generic records table keyed by the imported schema;
  SQL export generates real `CREATE TABLE` + `INSERT` statements per table.
- Attachment/OLE columns are kept as a byte-count reference with a warning in
  the migration report; they are not editable on the web.
- The sample file in `test/fixtures/access-sample.accdb` comes from the
  `mdb-reader` test suite (MIT, © andipaetzold and contributors) and is used
  for tests and as the in-app downloadable example.
