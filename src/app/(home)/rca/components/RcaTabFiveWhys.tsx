"use client";

import React, { useCallback, useRef, useState } from "react";
import { Text } from "@/components";
import Input from "@/components/input/Input";
import { Button } from "@/components";
import { ComponentGuard } from "@/components/content-guard";
import {
  postRcaFiveWhysService,
  putRcaFiveWhysService,
  deleteRcaFiveWhysService,
} from "@/app/actions/rcas";
import type { Rca5WhysEntry } from "@/types";
import { getDefaultFiveWhysEntries } from "../lib/rca-storage";
import { toast } from "sonner";

const LOCAL_ID_PREFIX = "fw-";

function isLocalId(id: string): boolean {
  return id.startsWith(LOCAL_ID_PREFIX);
}

function whyLabel(level: number): string {
  const j = level % 10;
  const k = level % 100;
  const ord =
    j === 1 && k !== 11 ? "st" : j === 2 && k !== 12 ? "nd" : j === 3 && k !== 13 ? "rd" : "th";
  return `${level}${ord} Why?`;
}

interface RcaTabFiveWhysProps {
  entries: Rca5WhysEntry[];
  onChange: (entries: Rca5WhysEntry[]) => void;
  problemLabel?: string;
  rcaId?: string;
  initiatedById?: string;
}

export function RcaTabFiveWhys({
  entries,
  onChange,
  problemLabel,
  rcaId,
  initiatedById,
}: RcaTabFiveWhysProps) {
  const [saving, setSaving] = useState(false);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const addWhy = useCallback(() => {
    const nextLevel = (entries.reduce((max, e) => Math.max(max, e.level), 0) || 0) + 1;
    onChange([
      ...entries,
      {
        id: `${LOCAL_ID_PREFIX}${Date.now()}`,
        level: nextLevel,
        statement: "",
        evidenceReference: "",
      },
    ]);
  }, [entries, onChange]);

  const updateEntry = useCallback(
    (id: string, updates: Partial<Rca5WhysEntry>) => {
      onChange(entries.map((e) => (e.id === id ? { ...e, ...updates } : e)));
    },
    [entries, onChange]
  );

  const removeEntry = useCallback(
    (entry: Rca5WhysEntry) => {
      const applyLocalRemove = () => {
        onChange(
          entries
            .filter((e) => e.id !== entry.id)
            .map((e, i) => ({ ...e, level: i + 1 }))
        );
      };
      if (!rcaId || isLocalId(entry.id)) {
        applyLocalRemove();
        return;
      }
      deleteRcaFiveWhysService(rcaId, entry.id)
        .then((res) => {
          if (!res.success) {
            toast.error(res.message ?? "Failed to delete 5 Whys entry.");
            return;
          }
          applyLocalRemove();
        })
        .catch(() => toast.error("Failed to delete 5 Whys entry."));
    },
    [entries, onChange, rcaId]
  );

  const handleSave = useCallback(() => {
    const latest = entriesRef.current;
    if (!rcaId || !initiatedById) {
      toast.info("Save the RCA first, then save 5 Whys here.");
      return;
    }
    const toSync = latest.filter((e) => (e.statement ?? "").trim().length > 0);
    if (toSync.length === 0) {
      toast.info("Enter at least one Why statement before saving.");
      return;
    }
    setSaving(true);
    let updated = [...latest];
    let index = 0;
    const runNext = () => {
      if (index >= toSync.length) {
        setSaving(false);
        onChange(updated);
        toast.success("5 Whys saved.");
        return;
      }
      const entry = toSync[index];
      const payload = {
        rca_id: rcaId,
        level: String(entry.level),
        statement: [entry.statement.trim()],
        evidence_reference: (entry.evidenceReference ?? "").trim(),
        created_by: { id: initiatedById },
      };
      const request = isLocalId(entry.id)
        ? postRcaFiveWhysService(payload)
        : putRcaFiveWhysService(entry.id, payload);
      request
        .then((res) => {
          if (!res.success) {
            toast.error(res.message ?? "Failed to save 5 Whys entry.");
          } else if (isLocalId(entry.id) && res.data) {
            const body = res.data as { data?: { id?: string }; id?: string };
            const backendId = body?.data?.id ?? body?.id;
            if (backendId) {
              updated = updated.map((e) => (e.id === entry.id ? { ...e, id: backendId } : e));
            }
          }
          index += 1;
          runNext();
        })
        .catch(() => {
          toast.error("Failed to save 5 Whys entry.");
          index += 1;
          runNext();
        });
    };
    runNext();
  }, [onChange, rcaId, initiatedById]);

  const rows = entries.length > 0 ? entries : getDefaultFiveWhysEntries();

  return (
    <div className="p-4 flex flex-col gap-4 max-w-4xl">
      <div className="flex items-center justify-between gap-4">
        <Text variant="h6">5 Whys</Text>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="small" onClick={addWhy}>
            Add Why
          </Button>
          <ComponentGuard permissions="rcas:update" unauthorizedFallback={null}>
            <Button
              type="button"
              variant="primary"
              size="small"
              onClick={handleSave}
              disabled={saving || !rcaId}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </ComponentGuard>
        </div>
      </div>

      <Input label="Problem" value={problemLabel ?? ""} disabled />

      {rows.map((entry) => (
        <div key={entry.id} className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          <Input
            label={whyLabel(entry.level)}
            name={`why-${entry.id}`}
            value={entry.statement}
            placeholder="Why?"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              updateEntry(entry.id, { statement: e.target.value })
            }
          />
          <div className="flex flex-col gap-1">
            <Input
              label="Evidence"
              name={`evidence-${entry.id}`}
              value={entry.evidenceReference ?? ""}
              placeholder="Evidence"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                updateEntry(entry.id, { evidenceReference: e.target.value })
              }
            />
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => removeEntry(entry)}
                className="self-start text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
