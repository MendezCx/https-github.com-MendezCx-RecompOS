import { describe, it, expect, vi, beforeEach } from 'vitest';
import { explainWeeklySummary } from '../src/gemini';
beforeEach(() => { localStorage.setItem('gemini_api_key', 'k'); });
describe('explain the weekly summary', () => {
  it('sends only the summary lines, never raw data', async () => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Nice week.' }] } }] }) }));
    vi.stubGlobal('fetch', f);
    const out = await explainWeeklySummary(['Training: 3 sessions this week.', 'Protein: 140 g a day on average.']);
    expect(out).toBe('Nice week.');
    const body = JSON.parse(f.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(body).toMatch(/Training: 3 sessions/);
    expect(body).toMatch(/Use only the numbers given/);
  });
  it('strips line breaks and quotes from the lines and caps their number', async () => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }));
    vi.stubGlobal('fetch', f);
    await explainWeeklySummary(['bad "quote"\nnewline', ...Array.from({ length: 30 }, (_, i) => `line ${i}`)]);
    const body = JSON.parse(f.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(body).not.toMatch(/"quote"/);
    expect((body.match(/^- /gm) || []).length).toBe(12);
  });
});
