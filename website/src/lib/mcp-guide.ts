import { mcpEndpoint } from '@/lib/mcp-tools';
import { absoluteUrl, site } from '@/lib/site';

/**
 * Copy for the setup guide on /mcp. English only for now: the other locales show
 * it as is. Code and the address are never translated anyway.
 */
export const ENDPOINT = mcpEndpoint(site.appUrl);

export type Guide = {
  id: string;
  name: string;
  /** One line under the tab: where this lives. */
  where: string;
  steps: string[];
  snippetLabel?: string;
  snippet?: string;
  /** What the person sees after pressing Connect. */
  after?: string;
};

export const guides: Guide[] = [
  {
    id: 'claude',
    name: 'Claude',
    where: 'Claude on the web, desktop and mobile. Custom connectors are on paid plans.',
    steps: [
      'Open claude.ai (or the desktop app) and go to Settings, then Connectors.',
      'Choose Add custom connector. Name it Waves and paste the server address.',
      'Press Add, then Connect. A Waves page opens: sign in and approve.',
      'Start a chat, open the + menu, make sure Waves is switched on, and ask away.',
    ],
    after:
      'Added on the web or desktop, the connector shows up in the Claude mobile app too. On the phone you only switch it on in a chat.',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    where:
      'ChatGPT on the web. Custom servers are web only, and Business, Enterprise and Edu admins add them for the workspace.',
    steps: [
      'On chatgpt.com open Plugins, press the plus button and choose Add custom MCP server.',
      'Name it Waves and paste the server address under Connection.',
      'Choose OAuth for authentication, tick “I understand and want to continue”, then Create as a plugin.',
      'Sign in and approve on the Waves page. In a new chat type @ and pick Waves, then ask.',
    ],
    after:
      'Older accounts see this under Settings, Apps, Create instead (turn on developer mode if it asks). The steps after that are the same.',
  },
  {
    id: 'codex',
    name: 'Codex',
    where: 'Codex CLI and the Codex IDE extension. They share one config file.',
    steps: [
      'Add the snippet to ~/.codex/config.toml (or .codex/config.toml in a trusted project).',
      'Run codex mcp login waves in a terminal. A browser opens: sign in to Waves and approve.',
      'Run codex mcp list to check it says Waves, then ask Codex about your groups.',
    ],
    snippetLabel: '~/.codex/config.toml',
    snippet: `[mcp_servers.waves]\nurl = "${ENDPOINT}"`,
    after:
      'On a machine with no browser add --no-browser to the login command and paste the redirect address back.',
  },
  {
    id: 'grok',
    name: 'Grok',
    where: 'Grok on grok.com and in the app. A custom connector may need a paid plan.',
    steps: [
      'Open grok.com and go to Connectors.',
      'Choose New connector, then Custom, and paste the server address.',
      'Sign in and approve on the Waves page that opens.',
      'Ask Grok about your groups. Tell it to only look if you would rather it did not add anything.',
    ],
  },
  {
    id: 'other',
    name: 'Any other MCP client',
    where: 'Cursor, VS Code, Perplexity and anything else that speaks MCP.',
    steps: [
      'Find where your app adds a remote or HTTP MCP server.',
      'Paste the server address. That is the only thing you need.',
      'Your app finds the sign-in page by itself. Approve it in the browser.',
    ],
    after:
      'Waves uses streamable HTTP with OAuth sign-in, and clients register themselves, so there is no client ID to copy.',
  },
];

export type Chat = { ask: string; steps: string[]; answer: string[]; foot?: string };

/** Six example prompts. The figures are illustrative; the tools named are the real ones. */
export const demoChats: Chat[] = [
  {
    ask: 'How much does everyone owe in Goa Trip?',
    steps: ['get_balances'],
    answer: ['Goa Trip, in rupees:', 'Priya is owed ₹3,150', 'Rahul owes ₹1,800', 'You owe ₹1,350'],
  },
  {
    ask: 'Add ₹1,200 dinner split with Priya and Rahul',
    steps: ['confirm_expense', 'add_expense'],
    answer: ['Done. Dinner, ₹1,200, paid by you.', 'Split three ways: ₹400 each.'],
    foot: 'Recorded in Flat 4B',
  },
  {
    ask: 'What is the simplest way to settle up Goa Trip?',
    steps: ['settlement_plan'],
    answer: ['Two payments settle everything:', 'You pay Priya ₹1,350', 'Rahul pays Priya ₹1,800'],
  },
  {
    ask: 'Rahul paid me ₹3,000 for the villa. Write that down.',
    steps: ['record_settlement'],
    answer: ['Noted: Rahul paid you ₹3,000.', 'Waves only records it. No money moved.'],
  },
  {
    ask: 'Show the last three expenses in Goa Trip',
    steps: ['list_expenses'],
    answer: ['Villa stay · ₹9,000', 'Taxi to the airport · ₹850', 'Beach shack lunch · ₹1,260'],
  },
  {
    ask: 'Send Priya a link to pay me back',
    steps: ['payment_link'],
    answer: [
      'Here is a UPI link for ₹1,350 that you can open in your own payments app.',
      'Waves never pays for you.',
    ],
  },
];

export const toc: [string, string][] = [
  ['setup', 'Set it up'],
  ['signin', 'What you will see'],
  ['demo', 'Try it'],
  ['safety', 'Safety and control'],
  ['faq', 'Questions'],
];

/** HowTo structured data: the shared sign-in path plus the Claude steps, the most common one. */
export function howToJsonLd(locale: string) {
  const claude = guides[0];
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'Connect an AI assistant to Waves',
    description:
      'Add the Waves MCP server to Claude, ChatGPT, Codex, Grok or any MCP client in about two minutes.',
    inLanguage: 'en',
    totalTime: 'PT2M',
    url: absoluteUrl(`/${locale}/mcp`),
    supply: [{ '@type': 'HowToSupply', name: 'A Waves account' }],
    tool: [{ '@type': 'HowToTool', name: `Server address ${ENDPOINT}` }],
    step: claude.steps.map((text, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: text.split('.')[0],
      text,
      url: `${absoluteUrl(`/${locale}/mcp`)}#setup`,
    })),
  };
}
