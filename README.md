# Pledgebook

**Live: https://blackcapweb.github.io/pledgebook/**

A web app for public promises that settle themselves on [GenLayer](https://genlayer.com).

1. **Pledge.** Write a statement, a deadline and the URL prefix where proof must appear (for example `https://github.com/acme/rocket/releases`).
2. **Prove.** Anyone submits a page under that prefix. GenLayer validators each load the page and ask an LLM whether it proves the pledge. A pledge counts as kept only if the validators agree and the quote they cite appears word for word on the page. Proof sent during the grace period must be a single excerpt that carries a full date; the contract parses every date in and around it and accepts only if all are on or before the deadline (the LLM never supplies the date). Every date in the excerpt must be on time, dates inside ISO timestamps count, and an excerpt that cuts through a word or date is refused. Each validator also has its own LLM audit the leader's exact excerpt (does it by itself show the pledge fulfilled, and is its date the fulfilment date?), so an unrelated on-page sentence with a convenient date can never become the stored proof. Failed proofs are counted for display but never block later proof.
3. **Settle.** Kept pledges store the proof URL and the quote. When the deadline and grace period pass with no proof, anyone can record the pledge as broken. Every address builds a public kept/broken record.

The Intelligent Contract, its tests and the consensus design are in [blackcapweb/genlayer-pledge-registry](https://github.com/blackcapweb/genlayer-pledge-registry).

## How the app talks to GenLayer

- Static site: `index.html`, `style.css`, `app.js`, `logo.svg`. No build step and no backend.
- [`genlayer-js`](https://www.npmjs.com/package/genlayer-js) (loaded as an ES module) reads with `readContract` (`list_pledges`, `pledge_count`, `get_pledge`, `get_record`) and writes with `writeContract` (`make_pledge`, `submit_evidence`, `mark_broken`, `withdraw`), then waits for the `ACCEPTED` receipt.
- Network: GenLayer Studio (studionet). Contract `0x35b47Fc6C933880594b5476C016660964A8641CB` ([explorer](https://explorer-studio.genlayer.com/address/0x35b47Fc6C933880594b5476C016660964A8641CB)).
- Account: on first visit the app creates a Studio test key and keeps it in the browser's local storage. It holds no real funds and Studio transactions need no gas.

## Try it (about 2 minutes)

1. Open the live site. The list shows existing pledges, for example `py314` (kept, with the quote *"This is the stable release of Python 3.14.0"*).
2. Make a pledge: id `my-first`, statement `The Python Software Foundation will publish the final Python 3.13.0 release`, proof prefix `https://www.python.org/downloads/release`, any future deadline.
3. On the new card, submit `https://www.python.org/downloads/release/python-3120/`. After about a minute the app says **Not shown** and the attempt count goes up.
4. Submit `https://www.python.org/downloads/release/python-3130/`. The card turns **Kept** and shows the verbatim quote from the page.
5. Under *Track record*, look up your address (prefilled): `1 kept, 0 broken`.

## Run locally

```bash
python -m http.server 8000   # then open http://localhost:8000
```

## License

MIT
