const provider = { id: "slow-worker", resolveAllocation: async (_profile, op) => ({ leaseId: `slow-${op}`, sharedHost: true }),
  provision: async () => { await new Promise(r => setTimeout(r, 20000)); throw new Error("The test worker could not start"); },
  inspect: async () => ({ status: "destroyed" }), destroy: async () => {}, validateSettings: value => value };
export default { id: "slow-worker", name: "slow-worker", description: "test", register(api) { api.registerWorkerProvider(provider); } };
