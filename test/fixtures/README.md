# Recorded API samples

One file per API page, saved by the `page-maker` agent (step 6) from a real response and trimmed to a few kB.
Tests replace `globalThis.fetch` with the fixture; no test uses the internet.

A fixture is either one JSON body used for every request, or, for adapters that make several requests:

```json
{ "__responses": [ { "match": "base=USD", "body": { } }, { "match": "base=EUR", "body": { } } ] }
```

It is registered in `API_PAGES` in `test/pages-from-api.test.js`. No fixture exists yet because no API page has been added.
