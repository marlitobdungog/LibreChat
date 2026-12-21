import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 393, height: 851 }, hasTouch: true });

for (const entry of ['direct', 'account menu', 'browser back']) {
  test(`Agents remains interactive after ${entry}`, async ({ page }) => {
    const agent = { id: 'agent_Bruno', name: 'Bruno', provider: 'openAI', model: 'test' };
    const chat = {
      conversationId: 'old',
      agent_id: agent.id,
      title: 'Fixture',
      endpoint: 'agents',
      model: 'test',
    };
    await page.route('**/api/agents?*', (route) => route.fulfill({ json: { data: [agent] } }));
    await page.route('**/api/agents/agent_Bruno', (route) => route.fulfill({ json: agent }));
    await page.route('**/api/convos?*', (route) =>
      route.fulfill({ json: { conversations: [chat], pages: 1 } }),
    );
    await page.route('**/api/convos/old', (route) => route.fulfill({ json: chat }));
    await page.route('**/api/convos/old/subagents', (route) =>
      route.fulfill({ json: { children: [] } }),
    );
    await page.route('**/api/messages/old', (route) => route.fulfill({ json: [] }));
    const tab = async (name: string) => {
      await page.getByTestId('team-tab-bar').locator(`a[href="/agents/${name}"]`).tap();
      await expect(page).toHaveURL(new RegExp('/agents/' + name + '$'));
    };
    await page.goto('/agents/team');
    if (entry !== 'direct') {
      await tab('you');
      await page.locator('a[href="/c/new"]:visible').first().tap();
      await page.getByTestId('header-open-sidebar-button').tap();
      await expect(page.getByTestId('app-pane')).toHaveJSProperty('inert', true);
      if (entry === 'browser back') {
        await page.goBack();
        await expect(page).toHaveURL(/\/agents\/you$/);
      } else {
        await page.getByTestId('nav-user').tap();
        await page.getByTestId('nav-agents-ui').tap();
        await expect(page).toHaveURL(/\/agents\/team$/);
      }
    }
    await expect(page.getByTestId('app-pane')).toHaveJSProperty('inert', false);
    await tab('updates');
    await tab('you');
    await tab('team');
    await page.locator('main a[href="/agents/agent_Bruno"]').last().tap();
    await expect(page).toHaveURL(/\/agents\/agent_Bruno\/c\/old$/);
    await expect(page.getByTestId('team-layout')).toBeVisible();
  });
}
