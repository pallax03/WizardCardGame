"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { useMemo, useState } from "react";

import {
  CATEGORY_ORDER,
  categoryFor,
  PRIORITY_ORDER,
  PRIORITY_RANK,
  SCENARIO_CATALOG,
  SCENARIO_CATALOG_BY_ID,
} from "../model/catalog";
import type {
  AdminDialogueLine,
  CategoryKey,
  PriorityKey,
  ScenarioCatalogEntry,
} from "../model/types";

/** Owns category tabs, priority filter/sorting, tone focus, and selected scenario. */
export function useStudioNavigation(lines: readonly AdminDialogueLine[]) {
  const [activeCategory, setActiveCategory] = useState<CategoryKey>("play");
  const [priorityFilter, setPriorityFilter] = useState<PriorityKey | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState<string>("wizard-clash");
  const [focusedTone, setFocusedTone] = useState<ActiveTone>("Friendly");

  const entriesByCategory = useMemo(() => {
    const map = new Map<CategoryKey, ScenarioCatalogEntry[]>();
    for (const key of CATEGORY_ORDER) map.set(key, []);
    for (const entry of SCENARIO_CATALOG) {
      map.get(categoryFor(entry))!.push(entry);
    }
    for (const list of map.values()) {
      list.sort((a, b) => PRIORITY_RANK[a.lane] - PRIORITY_RANK[b.lane]);
    }
    return map;
  }, []);

  const categoryEntries = useMemo(
    () => entriesByCategory.get(activeCategory) ?? [],
    [entriesByCategory, activeCategory],
  );

  const availablePriorities = useMemo(
    () =>
      PRIORITY_ORDER.filter((p) =>
        categoryEntries.some((e) => e.kind !== "shared-pool" && e.lane === p),
      ),
    [categoryEntries],
  );

  const activePriorityFilter =
    priorityFilter && availablePriorities.includes(priorityFilter)
      ? priorityFilter
      : null;

  const visibleEntries = activePriorityFilter
    ? categoryEntries.filter(
        (e) => e.kind === "shared-pool" || e.lane === activePriorityFilter,
      )
    : categoryEntries;

  // Keep board anchored to selectedId even while spring-loaded drag previews another category.
  const selectedEntry =
    SCENARIO_CATALOG_BY_ID.get(selectedId) ??
    categoryEntries[0] ??
    SCENARIO_CATALOG[0]!;

  const activeCountsForTone = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of lines) {
      if (!line.active || line.tone !== focusedTone) continue;
      map.set(line.scenarioId, (map.get(line.scenarioId) ?? 0) + 1);
    }
    return map;
  }, [lines, focusedTone]);

  const selectCategory = (cat: CategoryKey) => {
    setActiveCategory(cat);
    const list = entriesByCategory.get(cat) ?? [];
    if (list.length > 0 && !list.some((e) => e.id === selectedId)) {
      setSelectedId(list[0]!.id);
    }
  };

  const openScenario = (scenarioId: string, tone?: ActiveTone) => {
    const target = SCENARIO_CATALOG_BY_ID.get(scenarioId);
    if (target) setActiveCategory(categoryFor(target));
    setSelectedId(scenarioId);
    if (tone) setFocusedTone(tone);
  };

  return {
    activeCategory,
    setActiveCategory,
    focusedTone,
    setFocusedTone,
    selectedEntry,
    visibleEntries,
    availablePriorities,
    activePriorityFilter,
    togglePriorityFilter: (p: PriorityKey) =>
      setPriorityFilter((prev) => (prev === p ? null : p)),
    activeCountsForTone,
    selectCategory,
    selectScenario: setSelectedId,
    openScenario,
  };
}
