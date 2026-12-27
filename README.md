# p1-10841.github.io

Personal site of Mattia Bruscia, agentic engineer: <https://p1-10841.github.io>.

Static site built with Astro 5 and plain CSS. No UI framework, no analytics.

The site index has three branches. **Portfolio** leads to the home page, where the timeline ends at **Study**, **Newsletters** contains news by topic, and **Playbooks** contains the guides.

When published stories are available, **Newsletters → Cybersecurity** opens *Zero Day*, with security updates in Italian collected, written and published by an agent. The page opens on the latest day with stories, each with a title and a summary if available. The title links to the source, and the violet tab in the card's corner opens the full text.

Open earlier days individually to see their stories. Each displayed story has a node on the timeline.

Search across all days by title, summary or article text, or use the funnel button to filter by category, date and source, with or without words. Search tolerates typos; search and filters require JavaScript. [Cybersecurity news](https://p1-10841.github.io/news/cybersecurity/)

```sh
npm ci
npm run dev                 # http://localhost:4321, the only mode that shows drafts
npm run build               # static site in dist/
npm run preview             # serves dist/
```

See [AGENTS.md](AGENTS.md) for the code structure and publishing workflow.

The JetBrains Mono font is distributed under the SIL Open Font License (`public/fonts/OFL.txt`).
