// A deploy module for tests. It records deploys in the store and contacts no service.
class DeployError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DeployError';
    this.code = code;
  }
}

export function createDeployer({ store }) {
  return {
    label: 'Fixture host',
    removableRoles: ['web'],
    options: { '--note': { key: 'note', type: 'string' } },
    normalizeRoles(only) {
      if (only && only !== 'web') throw new DeployError('invalid-role', '--only must be web');
      return ['web'];
    },
    plan: async (ticket, roles, { note = null } = {}) => ({ ticket: ticket.id, targets: roles.map((role) => ({ role })), note, warnings: [] }),
    confirmation: (plan) => plan.targets.map((target) => target.role),
    async run(plan) {
      const entry = await store.update(plan.ticket, 'web', { status: 'deployed', url: 'https://web.fixture.invalid', runUrl: 'https://runs.fixture.invalid/1', note: plan.note });
      return { schemaVersion: '1', ticket: plan.ticket, status: 'deployed', roles: { web: entry } };
    },
    async undeploy(ticketId, roles) {
      const entries = await Promise.all(roles.map((role) => store.update(ticketId, role, { status: 'removed' })));
      return { schemaVersion: '1', ticket: ticketId, roles: Object.fromEntries(roles.map((role, index) => [role, entries[index]])) };
    },
    describe: async ({ ticketId = null } = {}) => ({ schemaVersion: '1', tickets: ticketId ? [await store.read(ticketId)] : await store.list() }),
  };
}
