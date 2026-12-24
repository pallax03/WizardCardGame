"use client";

import { Layers } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/dialog";
import { t } from "@/ui/i18n/core";
import { HelpCard, type HelpCardId } from "./HelpCard";

const studioI18n = t("dialogueStudio");

export function DialogueLegendDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-zinc-800 bg-zinc-950/95 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Layers className="size-5 text-fuchsia-400" />
            {studioI18n.legend.title}
          </DialogTitle>
          <DialogDescription>{studioI18n.legend.subtitle}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-1 lg:grid-cols-3">
          {studioI18n.legend.cards.map((card) => (
            <HelpCard
              key={card.id}
              id={card.id as HelpCardId}
              className={cn(card.id === "priority" && "lg:row-span-2")}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
