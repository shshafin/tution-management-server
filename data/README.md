# Bangladesh local geo index (SQLite)

## Runtime

- Autocomplete: `GET /api/v1/geo/autocomplete?q=Mirpur%2010&limit=8`
- Database file (default): `data/bd_places.sqlite` under the **server project root** (`process.cwd()`)
- Optional env: `GEO_DB_PATH` — absolute path or path relative to project root
- Uses Node.js built-in `node:sqlite` (no npm SQLite package)
- DB is opened **read-only**, single shared connection
- **Zero** runtime third-party geocoding APIs

## Deploy (VPS)

```bash
cd /var/www/tution-management-server

# Ensure the SQLite file exists (copy from release artifact or CI)
# Example: scp data/bd_places.sqlite user@host:/var/www/tution-management-server/data/

mkdir -p data
# GEO_DB_PATH is optional if file is at data/bd_places.sqlite
# echo 'GEO_DB_PATH=data/bd_places.sqlite' >> .env

npm install
npm run build
pm2 restart tution-management-server   # or your process name
```

Do **not** put `bd_places.sqlite` in the Next.js `public/` folder.

## Rebuild index (offline, not on request path)

Rebuild from Geofabrik BD PBF using `geo-poc/build_index.py`, then replace `data/bd_places.sqlite` and restart the Node process.
