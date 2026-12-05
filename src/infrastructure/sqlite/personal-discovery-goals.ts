import { randomUUID } from "node:crypto";
import {
  DEFAULT_PERSONAL_GOALS,
  normalizeGoalDomain,
  parsePersonalTargetRole,
  PERSONAL_GOAL_LIMIT,
  type PersonalSearchGoal,
} from "@/domain/candidates/personal-discovery";
import type { SqliteSimulationRepository } from "./database";

const setting = "personal.discovery-goals.v1";

export function listPersonalGoals(repository: SqliteSimulationRepository): PersonalSearchGoal[] {
  const saved = repository.getSetting(setting);
  if (!saved) return DEFAULT_PERSONAL_GOALS;
  const parsed: unknown = JSON.parse(saved);
  if (!Array.isArray(parsed) || parsed.length > PERSONAL_GOAL_LIMIT)
    throw new Error("personal-goals-storage-invalid");
  return parsed.map(goal => {
    if (typeof goal?.id !== "string" || !/^[a-z0-9-]{2,64}$/.test(goal.id) ||
        typeof goal.role !== "string" || typeof goal.companyDomain !== "string")
      throw new Error("personal-goals-storage-invalid");
    return {
      id: goal.id,
      role: parsePersonalTargetRole(goal.role),
      companyDomain: normalizeGoalDomain(goal.companyDomain),
    };
  });
}

export function savePersonalGoal(repository: SqliteSimulationRepository, input: {
  role: string; companyDomain: string; at: Date;
}): PersonalSearchGoal {
  const role = parsePersonalTargetRole(input.role);
  const companyDomain = normalizeGoalDomain(input.companyDomain);
  return repository.transaction(() => {
    const goals = listPersonalGoals(repository);
    const existing = goals.find(goal => goal.role === role && goal.companyDomain === companyDomain);
    if (existing) return existing;
    if (goals.length >= PERSONAL_GOAL_LIMIT) throw new Error("personal-goal-limit");
    const goal = { id: randomUUID(), role, companyDomain };
    repository.setSetting(setting, JSON.stringify([...goals, goal]), input.at);
    return goal;
  });
}

export function removePersonalGoal(repository: SqliteSimulationRepository, id: string, at: Date) {
  repository.transaction(() => {
    const goals = listPersonalGoals(repository);
    if (goals.length <= 1) throw new Error("personal-goal-keep-one");
    repository.setSetting(setting, JSON.stringify(goals.filter(goal => goal.id !== id)), at);
  });
}
