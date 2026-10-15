import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const defaultPath = "./data/pandamesh";
const databasePath = resolve(process.env.DATABASE_PATH ?? defaultPath);

let databasePromise: Promise<PGlite> | undefined;

async function createDatabase(): Promise<PGlite> {
  await mkdir(dirname(databasePath), { recursive: true });
  const db = new PGlite(databasePath);
  await db.waitReady;
  await migrate(db);
  return db;
}

export function getDatabase(): Promise<PGlite> {
  databasePromise ??= createDatabase();
  return databasePromise;
}

export async function createMemoryDatabase(): Promise<PGlite> {
  const db = new PGlite("memory://");
  await db.waitReady;
  await migrate(db);
  return db;
}

export async function migrate(db: PGlite): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id UUID PRIMARY KEY,
      objective TEXT NOT NULL DEFAULT 'Perform token due diligence',
      expected_result TEXT,
      context JSONB NOT NULL DEFAULT '{}'::jsonb,
      constraints JSONB NOT NULL DEFAULT '[]'::jsonb,
      network TEXT,
      contract_address TEXT,
      budget NUMERIC(18, 6) NOT NULL,
      currency TEXT NOT NULL,
      deadline TIMESTAMPTZ,
      risk_profile TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS agents (
      id UUID PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      skill TEXT,
      capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
      input_schema TEXT NOT NULL DEFAULT 'generic-task-v1',
      output_schema TEXT NOT NULL DEFAULT 'generic-deliverable-v1',
      verification_methods JSONB NOT NULL DEFAULT '["schema_validation"]'::jsonb,
      tools JSONB NOT NULL DEFAULT '[]'::jsonb,
      executor_kind TEXT NOT NULL DEFAULT 'adaptive_openai',
      source TEXT NOT NULL DEFAULT 'catalog',
      can_delegate BOOLEAN NOT NULL DEFAULT FALSE,
      price NUMERIC(18, 6) NOT NULL,
      expected_seconds INTEGER NOT NULL,
      reputation NUMERIC(5, 4) NOT NULL,
      wallet_address TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      registry_chain_id INTEGER,
      registry_address TEXT,
      registry_agent_id TEXT,
      owner_address TEXT,
      profile_uri TEXT,
      profile_hash TEXT,
      indexed_block BIGINT
    );

    CREATE TABLE IF NOT EXISTS agent_capability_listings (
      agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      capability TEXT NOT NULL,
      capability_hash TEXT NOT NULL,
      price NUMERIC(18, 6) NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      indexed_block BIGINT,
      PRIMARY KEY (agent_id, capability)
    );

    CREATE TABLE IF NOT EXISTS agent_registry_index_state (
      chain_id INTEGER NOT NULL,
      registry_address TEXT PRIMARY KEY,
      deployment_block BIGINT NOT NULL,
      last_indexed_block BIGINT,
      last_indexed_block_hash TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS agent_reputation_outcomes (
      registry_address TEXT NOT NULL,
      job_id TEXT NOT NULL,
      agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      capability TEXT NOT NULL,
      capability_hash TEXT NOT NULL,
      outcome TEXT NOT NULL,
      validator_score INTEGER NOT NULL,
      amount NUMERIC(18, 6) NOT NULL,
      verdict_hash TEXT NOT NULL,
      transaction_hash TEXT NOT NULL,
      block_number BIGINT NOT NULL,
      log_index INTEGER NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (registry_address, job_id)
    );

    CREATE TABLE IF NOT EXISTS subtasks (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      type TEXT,
      plan_key TEXT NOT NULL DEFAULT '',
      capability TEXT NOT NULL DEFAULT 'general.problem-solving',
      title TEXT NOT NULL,
      objective TEXT NOT NULL DEFAULT '',
      priority INTEGER NOT NULL DEFAULT 1,
      max_budget NUMERIC(18, 6) NOT NULL DEFAULT 0,
      inputs JSONB NOT NULL DEFAULT '[]'::jsonb,
      dependencies JSONB NOT NULL DEFAULT '[]'::jsonb,
      required_outputs JSONB NOT NULL DEFAULT '[]'::jsonb,
      acceptance_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
      verification_methods JSONB NOT NULL DEFAULT '["schema_validation"]'::jsonb,
      delegation_policy JSONB NOT NULL DEFAULT '{"allowed":false,"maxDepth":0,"maxSubagents":0,"maxBudget":0}'::jsonb,
      status TEXT NOT NULL,
      agent_id UUID REFERENCES agents(id),
      result JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS manager_runs (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      model TEXT,
      goal_summary TEXT NOT NULL,
      strategy TEXT NOT NULL,
      budget_reserve NUMERIC(18, 6) NOT NULL,
      assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
      attempts INTEGER NOT NULL,
      plan JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS market_data_snapshots (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      network_id TEXT NOT NULL,
      contract_address TEXT NOT NULL,
      source_urls JSONB NOT NULL,
      raw_payload JSONB NOT NULL,
      fetched_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS market_agent_runs (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      snapshot_id UUID NOT NULL REFERENCES market_data_snapshots(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      model TEXT,
      status TEXT NOT NULL,
      output JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS onchain_data_snapshots (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      providers JSONB NOT NULL,
      chain_id INTEGER NOT NULL,
      contract_address TEXT NOT NULL,
      source_urls JSONB NOT NULL,
      raw_payload JSONB NOT NULL,
      block_number BIGINT NOT NULL,
      fetched_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS onchain_agent_runs (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      snapshot_id UUID NOT NULL REFERENCES onchain_data_snapshots(id) ON DELETE CASCADE,
      mode TEXT NOT NULL,
      model TEXT,
      status TEXT NOT NULL,
      output JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS bids (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id),
      price NUMERIC(18, 6) NOT NULL,
      expected_seconds INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id),
      agreed_price NUMERIC(18, 6) NOT NULL,
      settlement_capability TEXT NOT NULL,
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS risk_decisions (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id),
      action TEXT NOT NULL,
      risk_score INTEGER NOT NULL,
      decision JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (subtask_id, agent_id)
    );

    CREATE TABLE IF NOT EXISTS validations (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      validator_type TEXT NOT NULL,
      approved BOOLEAN NOT NULL,
      score NUMERIC(5, 4),
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS deliverables (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id),
      capability TEXT NOT NULL,
      output JSONB NOT NULL,
      evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
      content_hash TEXT NOT NULL,
      submitted_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS verification_plans (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      deliverable_type TEXT NOT NULL,
      plan JSONB NOT NULL,
      plan_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS validator_verdicts (
      id UUID PRIMARY KEY,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      check_id TEXT NOT NULL,
      validator_id TEXT NOT NULL,
      branch TEXT NOT NULL,
      capability TEXT NOT NULL,
      status TEXT NOT NULL,
      score NUMERIC(5, 4) NOT NULL,
      critical BOOLEAN NOT NULL,
      verdict JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (subtask_id, check_id, validator_id)
    );

    CREATE TABLE IF NOT EXISTS task_syntheses (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      mode TEXT NOT NULL,
      model TEXT,
      report JSONB NOT NULL,
      content_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      assignment_id UUID REFERENCES assignments(id),
      amount NUMERIC(18, 6) NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL,
      transaction_hash TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS demo_treasury_accounts (
      currency TEXT PRIMARY KEY,
      initial_balance NUMERIC(18, 6) NOT NULL,
      available_balance NUMERIC(18, 6) NOT NULL,
      locked_balance NUMERIC(18, 6) NOT NULL DEFAULT 0,
      paid_balance NUMERIC(18, 6) NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (available_balance >= 0),
      CHECK (locked_balance >= 0),
      CHECK (paid_balance >= 0),
      CHECK (initial_balance = available_balance + locked_balance + paid_balance)
    );

    CREATE TABLE IF NOT EXISTS demo_escrows (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      assignment_id UUID NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id),
      agent_name TEXT NOT NULL,
      agent_address TEXT NOT NULL,
      amount NUMERIC(18, 6) NOT NULL,
      currency TEXT NOT NULL,
      state TEXT NOT NULL,
      job_id TEXT NOT NULL UNIQUE,
      protocol_version TEXT NOT NULL DEFAULT '2.0',
      verification_plan_hash TEXT NOT NULL,
      deliverable_hash TEXT,
      verdict_hash TEXT,
      dispute_reason_hash TEXT,
      resolution_hash TEXT,
      failure_reason TEXT,
      deadline TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS demo_ledger_entries (
      id BIGSERIAL PRIMARY KEY,
      escrow_id UUID NOT NULL REFERENCES demo_escrows(id) ON DELETE CASCADE,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      amount NUMERIC(18, 6) NOT NULL,
      currency TEXT NOT NULL,
      from_account TEXT NOT NULL,
      to_account TEXT NOT NULL,
      transaction_hash TEXT NOT NULL UNIQUE,
      block_number BIGINT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS simulation_delivery_attempts (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      subtask_id UUID NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
      attempt_number INTEGER NOT NULL,
      deliverable_hash TEXT NOT NULL,
      evidence_root TEXT NOT NULL,
      artifact_root TEXT NOT NULL,
      attempt_commitment TEXT NOT NULL,
      signer_address TEXT NOT NULL,
      signature TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (subtask_id, attempt_number),
      UNIQUE (subtask_id, deliverable_hash)
    );

    INSERT INTO demo_treasury_accounts (currency, initial_balance, available_balance)
      VALUES ('TEST_USDC', 10000, 10000), ('TEST_EURC', 10000, 10000)
      ON CONFLICT (currency) DO NOTHING;

    CREATE TABLE IF NOT EXISTS escrow_settlements (
      id UUID PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      assignment_id UUID NOT NULL UNIQUE REFERENCES assignments(id) ON DELETE CASCADE,
      job_id TEXT NOT NULL UNIQUE,
      mode TEXT NOT NULL,
      network TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      currency TEXT NOT NULL,
      token_address TEXT NOT NULL,
      escrow_address TEXT NOT NULL,
      agent_registry_address TEXT NOT NULL DEFAULT '',
      registry_agent_id TEXT NOT NULL DEFAULT '',
      payer_address TEXT NOT NULL,
      agent_address TEXT NOT NULL,
      amount NUMERIC(18, 6) NOT NULL,
      amount_raw TEXT NOT NULL,
      state TEXT NOT NULL,
      verification_plan_hash TEXT NOT NULL,
      capability_hash TEXT NOT NULL DEFAULT '',
      agent_profile_hash TEXT NOT NULL,
      job_commitment TEXT NOT NULL DEFAULT '',
      deliverable_hash TEXT,
      submission_root TEXT,
      verdict_hash TEXT,
      manager_summary_hash TEXT,
      finalization_root TEXT,
      transactions JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS reputation_events (
      id UUID PRIMARY KEY,
      agent_id UUID NOT NULL REFERENCES agents(id),
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      skill TEXT NOT NULL,
      outcome TEXT NOT NULL,
      score NUMERIC(5, 4),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS agent_reputation_records (
      assignment_id UUID PRIMARY KEY REFERENCES assignments(id) ON DELETE CASCADE,
      agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      subtask_id UUID NOT NULL UNIQUE REFERENCES subtasks(id) ON DELETE CASCADE,
      capability TEXT NOT NULL,
      outcome TEXT NOT NULL DEFAULT 'pending',
      validator_score NUMERIC(5, 4),
      approval_rating INTEGER,
      amount NUMERIC(18, 6) NOT NULL DEFAULT 0,
      expected_seconds INTEGER NOT NULL,
      started_at TIMESTAMPTZ,
      delivered_at TIMESTAMPTZ,
      finalized_at TIMESTAMPTZ,
      disputed BOOLEAN NOT NULL DEFAULT FALSE,
      chain_job_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE agent_reputation_records ADD COLUMN IF NOT EXISTS chain_job_id TEXT;

    CREATE TABLE IF NOT EXISTS human_escalations (
      id UUID PRIMARY KEY,
      dedupe_key TEXT NOT NULL UNIQUE,
      task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
      subtask_id UUID REFERENCES subtasks(id) ON DELETE SET NULL,
      escrow_id UUID,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
      suggested_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
      resolution_action TEXT,
      resolution_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      acknowledged_at TIMESTAMPTZ,
      resolved_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS human_oversight_state (
      id INTEGER PRIMARY KEY CHECK (id=1),
      emergency_stop BOOLEAN NOT NULL DEFAULT FALSE,
      reason TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    INSERT INTO human_oversight_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS task_events (
      id BIGSERIAL PRIMARY KEY,
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);
    CREATE INDEX IF NOT EXISTS idx_manager_runs_task_id ON manager_runs(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_market_snapshots_subtask_id ON market_data_snapshots(subtask_id, fetched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_market_runs_subtask_id ON market_agent_runs(subtask_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_onchain_snapshots_subtask_id ON onchain_data_snapshots(subtask_id, fetched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_onchain_runs_subtask_id ON onchain_agent_runs(subtask_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_task_events_task_id ON task_events(task_id, id);
    CREATE INDEX IF NOT EXISTS idx_risk_decisions_task_id ON risk_decisions(task_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_task_syntheses_task_id ON task_syntheses(task_id);
    CREATE INDEX IF NOT EXISTS idx_escrow_settlements_task_id ON escrow_settlements(task_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_assignment_unique ON payments(assignment_id) WHERE assignment_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_demo_escrows_task_id ON demo_escrows(task_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_demo_ledger_task_id ON demo_ledger_entries(task_id, id);
    CREATE INDEX IF NOT EXISTS idx_human_escalations_status ON human_escalations(status, severity, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_human_escalations_task ON human_escalations(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_agent_capability_lookup ON agent_capability_listings(capability, enabled, price);
    CREATE INDEX IF NOT EXISTS idx_agent_reputation_agent ON agent_reputation_outcomes(agent_id, capability);
    CREATE INDEX IF NOT EXISTS idx_local_reputation_agent ON agent_reputation_records(agent_id, capability, updated_at DESC);

    ALTER TABLE tasks
      ADD COLUMN IF NOT EXISTS objective TEXT NOT NULL DEFAULT 'Perform token due diligence';
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS expected_result TEXT;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS context JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE tasks ADD COLUMN IF NOT EXISTS constraints JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE tasks ALTER COLUMN network DROP NOT NULL;
    ALTER TABLE tasks ALTER COLUMN contract_address DROP NOT NULL;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS capabilities JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS input_schema TEXT NOT NULL DEFAULT 'generic-task-v1';
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS output_schema TEXT NOT NULL DEFAULT 'generic-deliverable-v1';
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS verification_methods JSONB NOT NULL DEFAULT '["schema_validation"]'::jsonb;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS tools JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS executor_kind TEXT NOT NULL DEFAULT 'adaptive_openai';
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'catalog';
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS can_delegate BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS registry_chain_id INTEGER;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS registry_address TEXT;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS registry_agent_id TEXT;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS owner_address TEXT;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS profile_uri TEXT;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS profile_hash TEXT;
    ALTER TABLE agents ADD COLUMN IF NOT EXISTS indexed_block BIGINT;
    ALTER TABLE agents ALTER COLUMN skill DROP NOT NULL;
    ALTER TABLE subtasks
      ADD COLUMN IF NOT EXISTS objective TEXT NOT NULL DEFAULT '';
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS plan_key TEXT NOT NULL DEFAULT '';
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS capability TEXT NOT NULL DEFAULT 'general.problem-solving';
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS inputs JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS dependencies JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS verification_methods JSONB NOT NULL DEFAULT '["schema_validation"]'::jsonb;
    ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS delegation_policy JSONB NOT NULL DEFAULT '{"allowed":false,"maxDepth":0,"maxSubagents":0,"maxBudget":0}'::jsonb;
    ALTER TABLE subtasks ALTER COLUMN type DROP NOT NULL;
    ALTER TABLE subtasks
      ADD COLUMN IF NOT EXISTS priority INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE subtasks
      ADD COLUMN IF NOT EXISTS max_budget NUMERIC(18, 6) NOT NULL DEFAULT 0;
    ALTER TABLE subtasks
      ADD COLUMN IF NOT EXISTS required_outputs JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE subtasks
      ADD COLUMN IF NOT EXISTS acceptance_criteria JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE assignments ADD COLUMN IF NOT EXISTS settlement_capability TEXT;
    UPDATE assignments assignment
      SET settlement_capability = subtask.capability
      FROM subtasks subtask
      WHERE assignment.subtask_id = subtask.id AND assignment.settlement_capability IS NULL;
    ALTER TABLE assignments ALTER COLUMN settlement_capability SET NOT NULL;
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS agent_registry_address TEXT NOT NULL DEFAULT '';
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS registry_agent_id TEXT NOT NULL DEFAULT '';
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS capability_hash TEXT NOT NULL DEFAULT '';
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS protocol_version TEXT NOT NULL DEFAULT '2.0';
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS job_commitment TEXT NOT NULL DEFAULT '';
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS submission_root TEXT;
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS manager_summary_hash TEXT;
    ALTER TABLE escrow_settlements ADD COLUMN IF NOT EXISTS finalization_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS dispute_reason_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS resolution_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS failure_reason TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS deadline TIMESTAMPTZ;
    UPDATE demo_escrows SET deadline = created_at + INTERVAL '24 hours' WHERE deadline IS NULL;
    ALTER TABLE demo_escrows ALTER COLUMN deadline SET NOT NULL;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS protocol_version TEXT NOT NULL DEFAULT '1.0';
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS assignment_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS capability_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS agent_profile_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS job_commitment TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS evidence_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS artifact_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS attempts_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS submission_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS agent_signer_address TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS agent_signature TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS verdict_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS manager_summary_hash TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS finalization_root TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS trust_signer_address TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS trust_signature TEXT;
    ALTER TABLE demo_escrows ADD COLUMN IF NOT EXISTS validator_attestations JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE demo_ledger_entries ADD COLUMN IF NOT EXISTS protocol_version TEXT NOT NULL DEFAULT '1.0';
    ALTER TABLE demo_ledger_entries ADD COLUMN IF NOT EXISTS commitment_hash TEXT;
    ALTER TABLE demo_ledger_entries ADD COLUMN IF NOT EXISTS simulated BOOLEAN NOT NULL DEFAULT TRUE;
    CREATE INDEX IF NOT EXISTS idx_agents_capabilities ON agents USING GIN (capabilities);
    CREATE INDEX IF NOT EXISTS idx_agent_registry_identity ON agents(registry_chain_id, registry_address, registry_agent_id);
    CREATE INDEX IF NOT EXISTS idx_subtasks_capability ON subtasks(capability);
    CREATE INDEX IF NOT EXISTS idx_validator_verdicts_subtask ON validator_verdicts(subtask_id, branch);
    CREATE INDEX IF NOT EXISTS idx_simulation_attempts_subtask ON simulation_delivery_attempts(subtask_id, attempt_number);
  `);
}
