# Performance: the applications list query

**Query under test**

```sql
SELECT * FROM applications
WHERE status = 'in_review'
ORDER BY created_at DESC
LIMIT 50;
```

This is the main screen staff see: the newest applications in a given status.
All numbers below are from a local `postgres:18` container seeded with
**100 000** synthetic rows (`npm run seed`), after `ANALYZE applications`.

Read a plan from the bottom up. The two things that matter here are **which
scan node** feeds the query and **whether there is a `Sort` node**.

---

## Part 1 — which index for `WHERE status ORDER BY created_at DESC LIMIT 50`

### Scenario A: no index on `status`

```
Limit  (cost=3841.17..3841.30 rows=50) (actual time=5.098..5.102 rows=50)
  Buffers: shared hit=2088
  ->  Sort  (Sort Key: created_at DESC, Sort Method: top-N heapsort)
        ->  Seq Scan on applications  (actual time=0.004..4.129 rows=15047)
              Filter: (status = 'in_review')
              Rows Removed by Filter: 84953
```

Postgres reads **every one of the 100 000 rows** (`Seq Scan`), throws away the
84 953 that don't match, then sorts the survivors to find the top 50.
**~5.1 ms, 2088 buffers.**

### Scenario B: single-column index on `(status)`

```
Limit  (actual time=2.867..2.870 rows=50)
  ->  Sort  (Sort Key: created_at DESC, Sort Method: top-N heapsort)
        ->  Bitmap Heap Scan on applications  (rows=15047)
              ->  Bitmap Index Scan on idx_apps_status
```

The index now finds the 15 047 `in_review` rows without scanning the whole
table — but Postgres **still has to `Sort` them** by `created_at`, because the
index knows nothing about that column's order. **~2.9 ms.** Better, but the sort
is still doing real work and gets worse as a status accumulates rows.

### Scenario C: composite index on `(status, created_at DESC, id DESC)`

```
Limit  (cost=0.42..25.46 rows=50) (actual time=0.027..0.079 rows=50)
  Buffers: shared hit=50 read=4
  ->  Index Scan using IDX_applications_status_created_at  (actual time=0.026..0.077 rows=50)
        Index Cond: (status = 'in_review')
```

No `Sort` node at all, and no `Bitmap Heap Scan`. The index already stores the
`in_review` rows in `created_at DESC` order, so Postgres walks the index, reads
the first 50 entries, and **stops**. **~0.09 ms, 54 buffers.**

| Scenario | Scan | Sort? | Buffers | Exec time |
| --- | --- | --- | --- | --- |
| A — no index | Seq Scan | yes | 2088 | 5.11 ms |
| B — `(status)` | Bitmap Index + Heap | **yes** | ~2100 | 2.88 ms |
| C — `(status, created_at DESC, id DESC)` | **Index Scan** | **no** | 54 | **0.09 ms** |

**Decision:** ship scenario C. See migration
`AddApplicationsStatusCreatedAtIndex`. We dropped the standalone `(status)`
index because a composite index with `status` as its leading column already
serves plain `WHERE status = ?` lookups — keeping both would just be a second
index to maintain on every write.

> Why is `created_at` listed `DESC` in the index? A B-tree can be scanned
> forwards or backwards, so `(status, created_at)` can serve both orders. We
> spell out `DESC` so that our exact `ORDER BY created_at DESC, id DESC` is a
> pure forward scan, and — more importantly — so the keyset comparison below is
> a single forward range scan.

---

## Part 2 — keyset (cursor) pagination vs `OFFSET`

`GET /applications` pages with a cursor: `?cursor=<opaque>&limit=50`. The cursor
encodes the `(created_at, id)` of the last row the client has seen, and the next
page is "everything strictly older":

```sql
SELECT * FROM applications
WHERE status = 'submitted'
  AND (created_at, id) < ($cursor_created_at, $cursor_id)
ORDER BY created_at DESC, id DESC
LIMIT 50;
```

### Why not `OFFSET`?

`OFFSET` has to **produce and then discard** every row before the offset. Deep
pages get linearly slower. At offset 60 000:

```
OFFSET 60000 LIMIT 50:
Limit  (actual time=31.272..31.285 rows=50)
  Buffers: shared hit=60022 read=363
  ->  Index Scan ...  (actual time=0.029..30.007 rows=60050)   <- read 60 050 rows
```

**31.3 ms, 60 385 buffers** — and it keeps climbing with depth.

### Keyset at the same depth

```
(created_at, id) < cursor, LIMIT 50:
Limit  (actual time=0.017..0.030 rows=50)
  Buffers: shared hit=52 read=1
  ->  Index Scan ...  Index Cond: (status = 'submitted'
        AND (ROW(created_at, id) < ROW('2025-03-24 ...', 'b304...')))  rows=50
```

**0.036 ms, 53 buffers** — reads exactly 50 rows.

| Page at depth 60 000 | Rows read | Buffers | Exec time |
| --- | --- | --- | --- |
| `OFFSET 60000 LIMIT 50` | 60 050 | 60 385 | 31.3 ms |
| keyset `(created_at,id) < cursor` | 50 | 53 | **0.036 ms** |

~870× faster, and **constant cost** no matter how deep you page — because the
row-value comparison `(created_at, id) < (...)` is a single range seek on the
composite index (note `ROW(created_at, id) < ROW(...)` in the `Index Cond`).

The `id` tie-breaker matters: without it, two rows sharing a `created_at` could
land on a page boundary and be skipped or shown twice. `(created_at, id)` is
unique and totally ordered, so pages never overlap or gap.

### Trade-offs of keyset

- No "jump to page 37" — you can only go to the next/previous page. That's fine
  for an infinite-scroll / "load more" staff UI and is the common real-world
  choice for large tables.
- The cursor is opaque (base64url) so clients don't depend on its shape.

---

## How to reproduce

```bash
cd api
npm run seed                 # 100k rows (SEED_COUNT=... to change)
```

```bash
docker compose exec -T db psql -U enroldesk -d enroldesk
```

```sql
ANALYZE applications;
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM applications WHERE status='in_review'
ORDER BY created_at DESC LIMIT 50;
```
