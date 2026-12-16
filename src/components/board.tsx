"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { PIPELINE_STATUSES, type PipelineStatus } from "@/lib/constants";
import { statusLabel } from "@/lib/format";
import { moveStageAction } from "@/server/actions";
import { StageDot } from "@/components/ui";

export type BoardCard = {
  id: string;
  leadNo: string;
  name: string;
  subtitle: string;
  budget: string;
  ownerInitials: string;
  followUpLabel: string | null;
  overdue: boolean;
  sourceLabel: string;
  status: PipelineStatus;
};

export function PipelineBoard({
  columns,
  canWrite,
  showLost,
}: {
  columns: Record<PipelineStatus, BoardCard[]>;
  canWrite: boolean;
  showLost: boolean;
}) {
  const router = useRouter();
  const [board, setBoard] = useState(columns);
  const [source, setSource] = useState(columns);
  const [error, setError] = useState("");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const visible = showLost
    ? PIPELINE_STATUSES
    : PIPELINE_STATUSES.filter((status) => status !== "lost");

  if (columns !== source) {
    setSource(columns);
    setBoard(columns);
  }

  async function move(id: string, status: PipelineStatus) {
    const current = PIPELINE_STATUSES.flatMap((key) => board[key]).find((card) => card.id === id);
    if (!current || current.status === status) return;
    const previous = board;
    setBoard((state) => {
      const next = { ...state, new: [...state.new], contacted: [...state.contacted], qualified: [...state.qualified], won: [...state.won], lost: [...state.lost] };
      for (const key of PIPELINE_STATUSES) {
        next[key] = next[key].filter((card) => card.id !== id);
      }
      next[status] = [{ ...current, status }, ...next[status]];
      return next;
    });
    const result = await moveStageAction(id, status);
    if (!result.ok) {
      setBoard(previous);
      setError(result.error);
      return;
    }
    setError("");
    router.refresh();
  }

  function onDragEnd(event: DragEndEvent) {
    const status = event.over?.id;
    if (!canWrite || typeof status !== "string") return;
    if (!PIPELINE_STATUSES.includes(status as PipelineStatus)) return;
    move(String(event.active.id), status as PipelineStatus);
  }

  return (
    <div>
      {error ? <p className="mb-3 text-[13px] text-danger">{error}</p> : null}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {visible.map((status) => (
            <Column
              key={status}
              status={status}
              cards={board[status]}
              canWrite={canWrite}
              onMove={move}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

function Column({
  status,
  cards,
  canWrite,
  onMove,
}: {
  status: PipelineStatus;
  cards: BoardCard[];
  canWrite: boolean;
  onMove: (id: string, status: PipelineStatus) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section
      ref={setNodeRef}
      className={`w-[260px] shrink-0 rounded-lg border bg-white ${isOver ? "border-accent" : "border-line"}`}
    >
      <header className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="flex items-center gap-2 text-[13px] font-medium">
          <StageDot status={status} />
          {statusLabel(status)}
        </span>
        <span className="num text-[12px] text-muted">{cards.length}</span>
      </header>
      <div className="space-y-2 p-2">
        {cards.length === 0 ? (
          <p className="px-1 py-6 text-[12px] text-muted">No leads in {statusLabel(status).toLowerCase()}.</p>
        ) : (
          cards.map((card) => (
            <Card key={card.id} card={card} canWrite={canWrite} onMove={onMove} />
          ))
        )}
      </div>
    </section>
  );
}

function Card({
  card,
  canWrite,
  onMove,
}: {
  card: BoardCard;
  canWrite: boolean;
  onMove: (id: string, status: PipelineStatus) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.id,
    disabled: !canWrite,
  });
  return (
    <article
      ref={setNodeRef}
      className={`rounded-md border border-line bg-paper p-2 ${isDragging ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/app/leads/${card.id}`} className="min-w-0">
          <p className="truncate text-[13px] font-medium">{card.name}</p>
          <p className="truncate text-[12px] text-muted">{card.subtitle}</p>
        </Link>
        {canWrite ? (
          <button
            type="button"
            className="cursor-grab px-1 text-[12px] text-muted"
            aria-label={`Drag ${card.name}`}
            {...listeners}
            {...attributes}
          >
            ⋮⋮
          </button>
        ) : null}
      </div>
      <p className="num mt-2 text-[12px]">{card.budget || "Budget not given"}</p>
      <p className="mt-1 flex items-center justify-between text-[12px]">
        <span className="text-muted">{card.ownerInitials || "—"} · {card.sourceLabel}</span>
        <span className={card.overdue ? "text-danger" : "text-muted"}>
          {card.followUpLabel ? card.followUpLabel : "No follow-up"}
          {card.overdue ? " overdue" : ""}
        </span>
      </p>
      <p className="num mt-1 text-[11px] text-muted">{card.leadNo}</p>
      {canWrite ? (
        <label className="mt-2 block">
          <span className="sr-only">Move {card.name}</span>
          <select
            className="control py-1 text-[12px]"
            value=""
            onChange={(event) => {
              const next = event.target.value as PipelineStatus;
              if (next) onMove(card.id, next);
            }}
          >
            <option value="">Move to…</option>
            {PIPELINE_STATUSES.filter((status) => status !== card.status).map((status) => (
              <option key={status} value={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </article>
  );
}
