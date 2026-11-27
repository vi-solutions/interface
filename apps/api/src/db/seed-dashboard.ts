import { config } from "dotenv";
import { createHash, randomBytes } from "crypto";
import { join } from "path";
import { Pool } from "pg";
import * as bcrypt from "bcrypt";

config({ path: join(__dirname, "..", "..", "..", "..", ".env"), quiet: true });

// Stable IDs let the visual fixtures be refreshed without touching other records.
function id(key: string) {
  const hex = createHash("sha256").update(`interface-dashboard-demo-v1:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function day(offset: number) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

async function seed() {
  const connectionString = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/interface_env";
  const target = new URL(connectionString);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) || /prod/i.test(target.pathname)) {
    throw new Error("Dashboard demo data can only be seeded into a local development database.");
  }
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const db = await pool.connect();
  const counts: Record<string, number> = {};
  try {
    await db.query("BEGIN");
    const { rows: admins } = await db.query<{ id: string }>("SELECT id FROM users WHERE active = TRUE AND is_admin = TRUE ORDER BY created_at, id");
    if (!admins.length) throw new Error("An existing active admin is needed for dashboard task assignments.");
    const owner = admins[0].id;

    // Table and column names below are defined only by this script.
    async function upsert(table: string, key: string, values: Record<string, unknown>) {
      const columns = ["id", ...Object.keys(values)];
      const updates = Object.keys(values).filter((column) => column !== "password_hash");
      await db.query(
        `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})
         ON CONFLICT (id) DO UPDATE SET ${updates.map((column) => `${column} = EXCLUDED.${column}`).join(", ")}`,
        [id(key), ...Object.values(values)],
      );
      counts[table] = (counts[table] ?? 0) + 1;
      return id(key);
    }

    const staff = [
      { key: "maya", name: "Maya Chen", rate: 13000, cost: 6200 },
      { key: "liam", name: "Liam Fraser", rate: 10000, cost: 4800 },
      { key: "priya", name: "Priya Patel", rate: 8500, cost: 3700 },
      { key: "noah", name: "Noah Wilson", rate: 5500, cost: 2700 },
    ];
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    for (const person of staff) {
      await upsert("users", `staff:${person.key}`, { name: person.name, email: `dashboard-demo-${person.key}@example.invalid`, role: "employee", is_admin: false, active: true, rate_cents: person.rate, hourly_cost_cents: person.cost, password_hash: passwordHash });
    }
    const clients = ["Kootenay Valley Regional District", "Columbia Watershed Society", "Summit Renewables"];
    for (let index = 0; index < clients.length; index++) {
      await upsert("clients", `client:${index}`, { name: `${clients[index]} (Demo)`, address: "Salmo, BC", notes: "Dashboard visual seed — fictional demonstration client.", archived_at: null });
      await upsert("contacts", `contact:${index}`, { client_id: id(`client:${index}`), name: ["Avery Campbell", "Morgan Brooks", "Jamie Ellis"][index], email: `dashboard-demo-contact-${index}@example.invalid`, title: ["Project Coordinator", "Restoration Lead", "Environmental Manager"][index], agency: clients[index] });
    }

    const projects = [
      { key: "cedar", name: "Cedar Creek Riparian Assessment", client: 0, status: "active", phase: "assessment", hours: 160, dollars: null, field: 37.25, report: 16, plan: 12.5, fieldBudget: 80 },
      { key: "highridge", name: "Highridge Wind Wildlife Monitoring", client: 2, status: "active", phase: "analysis", hours: 120, dollars: null, field: 77.5, report: 29.75, plan: 5, fieldBudget: 90 },
      { key: "columbia", name: "Lower Columbia Wetland Restoration", client: 1, status: "active", phase: "restoration", hours: null, dollars: 850000, field: 65, report: 36.5, plan: 6, fieldBudget: 60 },
      { key: "silver", name: "Silver Ridge Environmental Review", client: 2, status: "active", phase: "permitting", hours: null, dollars: 2000000, field: 28.5, report: 18.25, plan: 10, fieldBudget: 70 },
      { key: "trout", name: "Trout Lake Habitat Survey", client: 0, status: "active", phase: "reporting", hours: 80, dollars: null, field: 62.75, report: 23.75, plan: 5, fieldBudget: 70 },
      { key: "willow", name: "Willow Flats Baseline Study", client: 1, status: "active", phase: "assessment", hours: null, dollars: 600000, field: 0, report: 0, plan: 0, fieldBudget: 40 },
      { key: "alpine", name: "Alpine Access Road Permitting", client: 2, status: "on-hold", phase: "permitting", hours: 60, dollars: null, field: 10, report: 7, plan: 0, fieldBudget: 40 },
      { key: "aspen", name: "Aspen Park Restoration Plan", client: 0, status: "completed", phase: "reporting", hours: null, dollars: 500000, field: 12, report: 4, plan: 0, fieldBudget: 40 },
    ];
    const shiftCounts: Record<string, number> = {};
    async function time(projectKey: string, task: string | null, personKey: string, total: number, billable = true) {
      let remaining = Math.round(total * 100);
      let index = 0;
      const shifts = [750, 625, 550, 400, 700, 375];
      while (remaining > 0) {
        const hours = Math.min(remaining, shifts[index % shifts.length]);
        const sequence = shiftCounts[personKey] ?? 0;
        shiftCounts[personKey] = sequence + 1;
        await upsert("time_entries", `time:${projectKey}:${task ?? "general"}:${personKey}:${index}`, { project_id: id(`project:${projectKey}`), user_id: id(`staff:${personKey}`), task_id: task ? id(`task:${projectKey}:${task}`) : null, date: day(-30 + Math.min(29, Math.floor(sequence / 2))), hours: hours / 100, description: task === "field" ? "Site surveys, habitat mapping, and field observations." : task === "report" ? "Data analysis and technical report preparation." : "Project coordination and client communication.", billable });
        remaining -= hours;
        index++;
      }
    }

    for (const [index, project] of projects.entries()) {
      const pid = await upsert("projects", `project:${project.key}`, { client_id: id(`client:${project.client}`), name: project.name, code: `DEMO-${today.slice(0, 4)}-${String(index + 101)}`, description: "Demonstration project for dashboard visuals. Scope includes field assessment, reporting, and client coordination.", status: project.status, phase: project.phase, start_date: day(-40 + index), end_date: day(21 + index * 3), budget_hours: project.hours, budget_cents: project.dollars, project_manager_id: owner });
      for (const person of staff) {
        await upsert("project_user_rates", `rate:${project.key}:${person.key}`, { project_id: pid, user_id: id(`staff:${person.key}`), hourly_rate_cents: person.rate + (project.key === "columbia" ? 1500 : 0), daily_rate_cents: null });
      }
      const taskDefinitions = [
        { key: "field", name: "Field Assessment", budget: project.fieldBudget, counts: true },
        { key: "report", name: "Analysis & Reporting", budget: project.key === "highridge" ? 35 : 40, counts: true },
        { key: "coordination", name: "Project Coordination", budget: 24, counts: true },
        { key: "training", name: "Internal Training", budget: null, counts: false },
      ];
      for (const task of taskDefinitions) {
        const tid = await upsert("tasks", `task:${project.key}:${task.key}`, { project_id: pid, name: task.name, description: task.counts ? "Deliver project scope and document findings." : "Internal development; excluded from the client budget.", budget_hours: task.budget, counts_toward_budget: task.counts });
        if (task.budget) for (const [personIndex, person] of staff.slice(0, 3).entries()) {
          await upsert("task_user_budgets", `task-budget:${project.key}:${task.key}:${person.key}`, { task_id: tid, user_id: id(`staff:${person.key}`), budget_hours: Math.round(task.budget * [0.25, 0.35, 0.4][personIndex] * 100) / 100 });
        }
      }
      const fieldHours = Math.round(project.field * 0.6 * 4) / 4;
      await time(project.key, "field", "priya", fieldHours);
      await time(project.key, "field", "liam", project.field - fieldHours);
      await time(project.key, "report", "maya", project.report);
      await time(project.key, null, "noah", project.plan);
      if (index < 5) await time(project.key, "training", "priya", 2.5, false);
      for (const [milestoneIndex, milestone] of [
        { name: "Kickoff & scope confirmed", offset: -32, completed: true },
        { name: "Field survey complete", offset: index === 2 ? -3 : index === 0 ? 0 : 3 + index, completed: false },
        { name: "Draft report review", offset: 8 + index * 2, completed: false },
      ].entries()) {
        await upsert("milestones", `milestone:${project.key}:${milestoneIndex}`, { project_id: pid, name: milestone.name, date: day(milestone.offset), completed_at: milestone.completed || project.status === "completed" ? `${day(-20)}T12:00:00Z` : null });
      }
      await upsert("project_notes", `note:${project.key}`, { project_id: pid, user_id: owner, content: project.key === "columbia" ? "Additional restoration scope is driving the budget overrun. Confirm the change request with the client before scheduling the next field visit." : "Field schedule and reporting milestones reviewed with the client. Next update will include remaining budget and any scope changes." });
      const expense = await upsert("project_expenses", `expense:${project.key}`, { project_id: pid, expense_id: null, name: "Mileage", description: "Travel to and from the project site", type: "per_km", rate_cents: 72 });
      if (project.field > 0) await upsert("user_expenses", `user-expense:${project.key}`, { project_id: pid, project_expense_id: expense, user_id: id("staff:priya"), date: day(-5 - index), quantity: 148 + index * 12, total_cents: (148 + index * 12) * 72, notes: "Round trip for site surveys." });
    }

    const todoDefinitions = [
      { title: "Confirm wetland field access", description: "Check access arrangements with the landowner before the next survey.", due: 0 },
      { title: "Review restoration change request", description: "Compare the additional scope with the remaining budget and prepare a client update.", due: -2 },
      { title: "Send weekly project updates", description: "Include upcoming milestones, progress, and hours remaining for each active project.", due: 2 },
      { title: "Book winter wildlife survey crew", description: "Confirm crew availability and equipment for the next monitoring window.", due: 5 },
    ];
    for (const admin of admins) for (const [index, todo] of todoDefinitions.entries()) {
      await upsert("todos", `todo:${admin.id}:${index}`, { title: todo.title, description: todo.description, assignee_id: admin.id, due_date: day(todo.due), completed_at: null, created_by_id: owner });
    }
    await upsert("todos", "todo:completed", { title: "Finalize field safety briefing", description: "Completed crew orientation for this monitoring season.", assignee_id: owner, due_date: day(-5), completed_at: `${day(-4)}T15:00:00Z`, created_by_id: owner });
    await upsert("task_templates", "template:review", { title: "Review client deliverable", description: "Check scope, technical findings, and budget before sending the draft to the client." });
    await upsert("task_templates", "template:update", { title: "Send project status update", description: "Summarize progress, upcoming milestones, hours remaining, and any changes in scope." });

    await db.query("COMMIT");
    console.log(`Dashboard demo data seeded for ${today} (America/Vancouver).`);
    console.log(JSON.stringify(counts, null, 2));
    console.log("Existing records and account passwords were preserved. Demo projects use DEMO codes; demo clients are labelled (Demo).");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
    await pool.end();
  }
}

seed().catch((error) => { console.error("Dashboard seed failed:", error.message); process.exitCode = 1; });
