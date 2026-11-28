"use client";

import * as React from "react";
import { FileCheck2, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PrimaryButton } from "@/components/ui/primary-button";
import { cn } from "@/lib/utils";

const REQUIRED_HEADERS = ["transaction_id", "customer", "amount", "status"];
const MAX_SIZE = 5 * 1024 * 1024;

interface ParseResult {
  ok: boolean;
  rows: number;
  headers: string[];
  errors: string[];
}

function parseCsv(text: string): ParseResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const errors: string[] = [];
  if (lines.length === 0) {
    return { ok: false, rows: 0, headers: [], errors: ["File is empty."] };
  }
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    errors.push(`Missing required columns: ${missing.join(", ")}.`);
  }
  const rows = Math.max(0, lines.length - 1);
  if (rows === 0) errors.push("No data rows found.");
  return { ok: errors.length === 0, rows, headers, errors };
}

export function ImportCsvDialog() {
  const [open, setOpen] = React.useState(false);
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<ParseResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [imported, setImported] = React.useState(false);

  const reset = () => {
    setFileName(null);
    setResult(null);
    setError(null);
    setImported(false);
  };

  const onFile = async (file: File) => {
    reset();
    setFileName(file.name);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a .csv file.");
      return;
    }
    if (file.size > MAX_SIZE) {
      setError("File is larger than 5 MB.");
      return;
    }
    try {
      const text = await file.text();
      setResult(parseCsv(text));
    } catch {
      setError("Could not read the file.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Upload /> Import CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import transactions</DialogTitle>
          <DialogDescription>
            Validate a CSV before import. Required columns: transaction_id,
            customer, amount, status.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/40">
            <Upload className="size-5" />
            <span>{fileName ?? "Choose a CSV file"}</span>
            <input
              type="file"
              accept=".csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />
          </label>

          {error ? (
            <p className="text-sm text-status-failed">{error}</p>
          ) : null}

          {result ? (
            <div
              className={cn(
                "rounded-lg border p-3 text-sm",
                result.ok
                  ? "border-status-recovered/40 bg-status-recovered/10 text-status-recovered"
                  : "border-status-failed/40 bg-status-failed/10 text-status-failed"
              )}
            >
              {result.ok ? (
                <p className="flex items-center gap-2 font-medium">
                  <FileCheck2 className="size-4" /> Valid CSV — {result.rows}{" "}
                  rows ready.
                </p>
              ) : null}
              {result.errors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </div>
          ) : null}

          {imported ? (
            <p className="text-sm text-muted-foreground">
              Backend not connected — {result?.rows ?? 0} rows validated but not
              persisted.
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <PrimaryButton
            onClick={() => setImported(true)}
            disabled={!result?.ok}
          >
            Import
          </PrimaryButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
