"use client";

import { useEffect, useId, useMemo, useRef, useState, useCallback } from "react";
import AppLayout from "@/components/AppLayout";
import { useContentCreators } from "@/hooks/useCreators";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent, CardFooter } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Label as RechartsLabel, Pie, PieChart } from "recharts";
import { Plus, MoreHorizontal, Check, Info, Search, CalendarIcon } from "lucide-react";
import { resolveUserName } from "@/components/DeletedUser";
import { useUserName } from "@/hooks/useUserName";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/firebase-config";
import {
  type CampaignEntry, type CRType, type CRStatus, type CRPriority, type CallType, type Creator,
  STATUS_COLORS, STATUS_DOT, PRIORITY_COLORS, TYPE_LABELS, truncate, formatAmount, sortByStatus,
  firestoreToEntry, formatInTimezone, formatDueDate, COMMON_TIMEZONES, CAMPAIGN_TYPES,
} from "@/lib/campaignTracking";
import { useUserData } from "@/hooks/useUserData";
import { useBasicUsers } from "@/hooks/useBasicUsers";
import { apiRequest } from "@/lib/clientApi";
import { EMPTY_FAN_PICK, FanPicker, isFanPickComplete, type FanPickValue } from "@/components/fans/FanPicker";
import { CustomAccountField, accountSummary, showAccountSummary, useWizardAccount } from "@/components/fans/CustomAccountField";
import { toast } from "sonner";
import { TransferDialog, ConfirmDialog, ARCHIVE_CR_TEXT, UNARCHIVE_CR_TEXT } from "@/components/campaign/entryActions";
import { CreatorAvatar } from '@/components/creators/CreatorChip';

// ─── Date picker ─────────────────────────────────────────────────────────────

function DatePickerInput({ value, onChange, className }: {
  value: string;
  onChange: (v: string) => void;
  className: string;
}) {
  const dateObj = value ? new Date(value + "T12:00:00") : undefined;
  const label = dateObj?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`${className} flex items-center gap-2 text-left`}>
          <CalendarIcon className="w-4 h-4 text-zinc-400 shrink-0" />
          {label ?? <span className="text-zinc-500">Pick a date</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={dateObj}
          onSelect={d => {
            if (!d) { onChange(""); return; }
            onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

// ─── Status badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: CRStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status]}`}>
      {status}
    </span>
  );
}

function StatusDot({ status }: { status: CRStatus }) {
  return <span className={`inline-block w-2 h-2 rounded-full ${STATUS_DOT[status]}`} />;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const labelId = useId();
  return (
    <div>
      <p id={labelId} className="text-xs text-zinc-400 mb-1">{label}</p>
      <div role="group" aria-labelledby={labelId}>{children}</div>
    </div>
  );
}

// ─── Reject Dialog ────────────────────────────────────────────────────────────

interface RejectDialogProps {
  entry: CampaignEntry;
  onClose: () => void;
  onRejected: () => void;
}

function RejectDialog({ entry, onClose, onRejected }: RejectDialogProps) {
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const handleReject = async () => {
    setSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Rejected", managerComment: comment }),
      });
      if (!res.ok) throw new Error();
      toast.success("Entry rejected");
      onRejected();
      onClose();
    } catch {
      toast.error("Failed to reject");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent showCloseButton={false} className="p-0 gap-0 border-0 shadow-none bg-transparent max-w-sm">
        <DialogTitle className="sr-only">Reject {entry.CR}</DialogTitle>
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Reject {entry.CR}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-zinc-400 mb-3">Provide a reason for rejection. The CA will be notified.</p>
          <textarea
            value={comment}
            onChange={e => setComment(e.target.value)}
            rows={4}
            placeholder="Enter reason..."
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500 resize-none"
          />
        </CardContent>
        <CardFooter className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            className="bg-red-600 hover:bg-red-700 text-white"
            onClick={handleReject}
            disabled={saving || !comment.trim()}
          >
            {saving ? "Rejecting..." : "Reject"}
          </Button>
        </CardFooter>
      </Card>
      </DialogContent>
    </Dialog>
  );
}

// ─── Manager View Card ────────────────────────────────────────────────────────

interface ManagerViewCardProps {
  entry: CampaignEntry;
  creatorName: string;
  userNames: Record<string, string>;
  onClose: () => void;
  onSaved: () => void;
  onDeleted?: () => void;
  onReject: (e: CampaignEntry) => void;
}

function ManagerViewCard({ entry, creatorName, userNames, onClose, onSaved, onDeleted, onReject }: ManagerViewCardProps) {
  const { userData } = useUserData();
  const userTz = userData?.timezone || undefined;
  const [fields, setFields] = useState({
    fanName: entry.fanName,
    profileLink: entry.profileLink,
    description: entry.description,
    length: entry.length ?? "",
    address: entry.address ?? "",
    socialUsername: entry.socialUsername ?? "",
    socialPlatform: entry.socialPlatform ?? "",
    totalAmount: String(entry.totalAmount),
    amountPaid: String(entry.amountPaid),
    dueDate: entry.dueDate ? entry.dueDate.split("T")[0] : "",
    dueTime: entry.dueDate?.includes("T") ? (entry.dueDate.split("T")[1]?.substring(0, 5) ?? "") : "",
    dueDateTimezone: entry.dueDateTimezone ?? "",
    callType: entry.callType ?? "",
  });
  const [priority, setPriority] = useState<CRPriority | "">(entry.priority ?? "");
  const [saving, setSaving] = useState(false);
  const [approveSaving, setApproveSaving] = useState(false);
  const [completeSaving, setCompleteSaving] = useState(false);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmUnarchive, setConfirmUnarchive] = useState(false);
  const [archiveSaving, setArchiveSaving] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);

  const hasChanged =
    fields.fanName !== entry.fanName ||
    fields.profileLink !== entry.profileLink ||
    fields.description !== entry.description ||
    fields.length !== (entry.length ?? "") ||
    fields.address !== (entry.address ?? "") ||
    fields.socialUsername !== (entry.socialUsername ?? "") ||
    fields.socialPlatform !== (entry.socialPlatform ?? "") ||
    fields.callType !== (entry.callType ?? "") ||
    fields.totalAmount !== String(entry.totalAmount) ||
    fields.amountPaid !== String(entry.amountPaid) ||
    fields.dueDate !== (entry.dueDate ? entry.dueDate.split("T")[0] : "") ||
    fields.dueTime !== (entry.dueDate?.includes("T") ? (entry.dueDate.split("T")[1]?.substring(0, 5) ?? "") : "") ||
    fields.dueDateTimezone !== (entry.dueDateTimezone ?? "") ||
    priority !== (entry.priority ?? "");

  const set = (k: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setFields(prev => ({ ...prev, [k]: e.target.value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const { dueTime, ...fieldsToSave } = fields;
      const saveDueDate = fields.dueDate
        ? (entry.type === "Call" && dueTime ? `${fields.dueDate}T${dueTime}` : fields.dueDate)
        : null;
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...fieldsToSave,
          dueDate: saveDueDate,
          totalAmount: Number(fields.totalAmount),
          amountPaid: Number(fields.amountPaid),
          priority: priority || null,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Saved");
      onSaved();
      onClose();
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleMarkComplete = async () => {
    setCompleteSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Completed", isArchived: true }),
      });
      if (!res.ok) throw new Error();
      toast.success("Marked as complete");
      onSaved();
      onClose();
    } catch {
      toast.error("Failed to mark as complete");
    } finally {
      setCompleteSaving(false);
      setConfirmComplete(false);
    }
  };

  const handleDelete = async () => {
    setDeleteSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Deleted");
      onDeleted?.();
      onClose();
    } catch {
      toast.error("Failed to delete");
    } finally {
      setDeleteSaving(false);
      setConfirmDelete(false);
    }
  };

  const handleApprove = async () => {
    setApproveSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "In Progress", priority: priority || null }),
      });
      if (!res.ok) throw new Error();
      toast.success("Approved — status set to In Progress");
      onSaved();
      onClose();
    } catch {
      toast.error("Failed to approve");
    } finally {
      setApproveSaving(false);
    }
  };

  const handleArchive = async () => {
    setArchiveSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Archived", totalAmount: entry.amountPaid, isArchived: false }),
      });
      if (!res.ok) throw new Error();
      toast.success("Archived");
      onSaved();
      onClose();
    } catch {
      toast.error("Failed to archive");
    } finally {
      setArchiveSaving(false);
      setConfirmArchive(false);
    }
  };

  const handleUnarchive = async () => {
    setArchiveSaving(true);
    try {
      const res = await apiRequest(`/api/campaign-tracking/${entry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "In Progress", isArchived: false }),
      });
      if (!res.ok) throw new Error();
      toast.success("Unarchived");
      onSaved();
      onClose();
    } catch {
      toast.error("Failed to unarchive");
    } finally {
      setArchiveSaving(false);
      setConfirmUnarchive(false);
    }
  };

  const inputClass = "w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500";

  return (
    <Dialog open onOpenChange={open => { if (!open && !hasChanged) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="p-0 gap-0 border-0 shadow-none bg-transparent max-h-[90vh] overflow-hidden"
      >
        <DialogTitle className="sr-only">{entry.CR}</DialogTitle>
      <Card className="w-full flex flex-col max-h-[90vh]">
        <CardHeader className="shrink-0 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CardTitle className="text-lg">{entry.CR}</CardTitle>
            </div>
            <StatusBadge status={entry.status} />
          </div>
          <p className="text-sm text-zinc-400">{creatorName} · {entry.type}</p>
          {(entry.status === "Awaiting Approval" || entry.status === "In Progress") && (
            <div className="mt-3 rounded-lg border border-zinc-700/60 bg-zinc-900/60 px-3 py-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-zinc-300">Approve this custom request?</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" aria-label="More info" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="text-xs text-zinc-300 w-72">
                    Approving a CR will send it to the creator, ensure all info is 100% correct before approving. If a CR requires more info, Reject it to send it back to the CA to resubmit.
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 h-7 text-xs"
                  onClick={handleApprove}
                  disabled={approveSaving || entry.status === "In Progress"}
                >
                  {approveSaving ? "Approving..." : "Approve"}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="flex-1 h-7 text-xs"
                  onClick={() => onReject(entry)}
                >
                  Reject
                </Button>
              </div>
            </div>
          )}
          {entry.status === "Rejected" && (
            <p className="mt-3 text-xs text-zinc-400 rounded-lg border border-zinc-700/60 bg-zinc-900/60 px-3 py-2.5">
              This custom has been sent back to the chatter and must be resubmitted.
            </p>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4 overflow-y-auto flex-1 pt-0">
          <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-zinc-800 bg-zinc-900/50 text-sm">
            <div><p className="text-xs text-zinc-500">Created By</p><p className="text-zinc-300">{resolveUserName(entry.createdBy, userNames)}</p></div>
            <div><p className="text-xs text-zinc-500">Last Edited By</p><p className="text-zinc-300">{resolveUserName(entry.lastEditedBy, userNames)}</p></div>
            <div><p className="text-xs text-zinc-500">Due Date</p><p className="text-zinc-300">{formatDueDate(entry.dueDate)}</p></div>
            <div><p className="text-xs text-zinc-500">Last Edited</p><p className="text-zinc-300">{formatInTimezone(entry.lastEditedTime, userTz)}</p></div>
          </div>
          <div className={`rounded-lg p-3 border ${Number(fields.amountPaid) >= Number(fields.totalAmount) ? "bg-green-500/5 border-green-500/20" : "bg-red-500/5 border-red-500/20"}`}>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Total Amount"><input type="number" value={fields.totalAmount} onChange={set("totalAmount")} className={inputClass} /></Field>
              <div>
                <div className="flex items-center gap-1 mb-1">
                  <p className="text-xs text-zinc-400">Amount Paid</p>
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" aria-label="More info" className="text-zinc-500 hover:text-zinc-300 transition-colors">
                        <Info className="w-3 h-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="text-xs text-zinc-300 w-60">
                      Always aim to complete payment plans with a fan!
                    </PopoverContent>
                  </Popover>
                </div>
                <input type="number" value={fields.amountPaid} onChange={set("amountPaid")} className={inputClass} />
              </div>
            </div>
          </div>
          <Field label="Fan Name"><input value={fields.fanName} onChange={set("fanName")} className={inputClass} /></Field>
          <Field label="Profile Link"><input value={fields.profileLink} onChange={set("profileLink")} className={inputClass} /></Field>
          <Field label="Description"><textarea value={fields.description} onChange={set("description")} rows={3} className={`${inputClass} resize-none`} /></Field>
          {(entry.type === "CR" || entry.type === "Call") && (
            <Field label="Length"><input value={fields.length} onChange={set("length")} className={inputClass} /></Field>
          )}
          {entry.type === "Item" && (
            <Field label="Address"><input value={fields.address} onChange={set("address")} className={inputClass} /></Field>
          )}
          {entry.type === "Call" && (
            <>
              <Field label="Call Type">
                <Select value={fields.callType} onValueChange={v => setFields(prev => ({ ...prev, callType: v }))}>
                  <SelectTrigger className="bg-zinc-800 border-zinc-700">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(["Clean Video", "Clean Voice", "NSFW Video", "NSFW Voice"] as CallType[]).map(ct => (
                      <SelectItem key={ct} value={ct}>{ct}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Social Platform"><input value={fields.socialPlatform} onChange={set("socialPlatform")} className={inputClass} /></Field>
              <Field label="Social Username"><input value={fields.socialUsername} onChange={set("socialUsername")} className={inputClass} /></Field>
            </>
          )}
          <Field label={entry.type === "Call" ? "Call Time" : "Due Date"}>
            {entry.type === "Call" ? (
              <div className="flex gap-2">
                <DatePickerInput
                  value={fields.dueDate}
                  onChange={v => setFields(prev => ({ ...prev, dueDate: v }))}
                  className={inputClass}
                />
                <input
                  type="time"
                  value={fields.dueTime}
                  onChange={e => setFields(prev => ({ ...prev, dueTime: e.target.value }))}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-zinc-500 [color-scheme:dark]"
                />
              </div>
            ) : (
              <DatePickerInput
                value={fields.dueDate}
                onChange={v => setFields(prev => ({ ...prev, dueDate: v }))}
                className={inputClass}
              />
            )}
          </Field>
          <Field label="Due Date Timezone">
            <Select value={fields.dueDateTimezone} onValueChange={v => setFields(prev => ({ ...prev, dueDateTimezone: v }))}>
              <SelectTrigger className="bg-zinc-800 border-zinc-700"><SelectValue placeholder="Select timezone..." /></SelectTrigger>
              <SelectContent>
                {COMMON_TIMEZONES.map(tz => <SelectItem key={tz.value} value={tz.value}>{tz.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority || "none"} onValueChange={v => setPriority(v === "none" ? "" : v as CRPriority)}>
              <SelectTrigger className="bg-zinc-800 border-zinc-700">
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="Low">Low</SelectItem>
                <SelectItem value="Medium">Medium</SelectItem>
                <SelectItem value="High">High</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {entry.managerComment && (
            <Field label="Manager Comment">
              <p className="text-sm text-zinc-300 italic p-2 rounded bg-zinc-800">{entry.managerComment}</p>
            </Field>
          )}
        </CardContent>
        <CardFooter className="flex justify-end gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">Actions</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {entry.status === "Rejected" && (
                <>
                  <DropdownMenuItem onClick={handleApprove} disabled={approveSaving}>
                    {approveSaving ? "Approving..." : "Approve"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                onClick={() => setConfirmComplete(true)}
                disabled={entry.status === "Completed"}
              >
                Mark as Complete
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShowTransfer(true)}>Transfer</DropdownMenuItem>
              <DropdownMenuSeparator />
              {entry.status === "Archived" ? (
                <DropdownMenuItem onClick={() => setConfirmUnarchive(true)}>Unarchive</DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => setConfirmArchive(true)}>Archive</DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {hasChanged && <span className="text-xs text-amber-400 mr-auto">Unsaved changes</span>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !hasChanged}>{saving ? "Saving..." : "Save"}</Button>
        </CardFooter>
      </Card>

      <AlertDialog open={confirmComplete} onOpenChange={open => { if (!open) setConfirmComplete(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark {entry.CR} as Complete?</AlertDialogTitle>
            <AlertDialogDescription>This will mark the entry as completed and archive it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={completeSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleMarkComplete} disabled={completeSaving}>
              {completeSaving ? "Completing..." : "Mark as Complete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={open => { if (!open) setConfirmDelete(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {entry.CR}?</AlertDialogTitle>
            <AlertDialogDescription>This action is permanent and cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={deleteSaving}
            >
              {deleteSaving ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {showTransfer && (
        <TransferDialog
          entryId={entry.id}
          currentOwnerUid={entry.createdBy}
          onClose={() => setShowTransfer(false)}
          onTransferred={onClose}
        />
      )}
      {confirmArchive && (
        <ConfirmDialog
          title="Archive Custom"
          description={ARCHIVE_CR_TEXT}
          onConfirm={handleArchive}
          onClose={() => setConfirmArchive(false)}
          loading={archiveSaving}
        />
      )}
      {confirmUnarchive && (
        <ConfirmDialog
          title="Unarchive Custom"
          description={UNARCHIVE_CR_TEXT}
          onConfirm={handleUnarchive}
          onClose={() => setConfirmUnarchive(false)}
          loading={archiveSaving}
        />
      )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Kanban primitives ────────────────────────────────────────────────────────

function KanbanBoard({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ columnWidth: "13rem", columnCount: 4, columnGap: "0.75rem" }}>
      {children}
    </div>
  );
}

function KanbanColumn({ creator, count, children }: {
  creator: Creator;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div
      className="break-inside-avoid mb-3 flex flex-col gap-1.5 rounded-xl p-2.5"
      style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="flex items-center justify-between mb-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <CreatorAvatar
            creatorId={creator.creatorID}
            name={creator.stageName}
            photoURL={creator.photoURL}
            className="size-4 text-[8px]"
          />
          <p className="text-sm font-semibold text-zinc-300 truncate">{creator.stageName}</p>
        </div>
        <span className="text-xs text-zinc-500 shrink-0">{count}</span>
      </div>
      {children}
    </div>
  );
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────

const AGING_BUCKETS = ["0-24h", "1-7d", "7-30d", ">30d"] as const;

// "\n" marks explicit line breaks for the slice-label renderer; labels
// without one break onto a new line at every space.
const AGING_LABELS: Record<(typeof AGING_BUCKETS)[number], string> = {
  "0-24h": "Today",
  "1-7d": "This week",
  "7-30d": "This month",
  ">30d": "Older than\na month",
};

// Snapped from the stock --chart-1..5 dark values, which fail the dataviz
// checks on this surface (chart-2/3 too light, chart-1 under 3:1 contrast).
// Same hues, lightness pulled into the dark band; validated CVD-safe.
const DONUT_COLORS = ["#4176f6", "#00a86f", "#cb7f00", "#a65af1", "#f63b5d"];

// Sequential red ramp (single hue, monotone lightness) for the ordered aging
// buckets; older = brighter/more red. Validated ordinal ramp for the dark card
// surface; foreground slice-label text stays >= 3.5:1 on every step.
const AGING_COLORS = ["#883835", "#af3c3a", "#d53c3d", "#ff2f3a"];

const RADIAN = Math.PI / 180;

// Whole-dollar display for the donut centre; rounds up so cents never show.
const formatAmountWhole = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Math.ceil(n));

// Renders a slice's label outside the segment, wrapping word-by-word onto
// extra lines so long names don't overflow the card.
function renderWrappedSliceLabel(props: unknown) {
  const { cx, cy, midAngle, outerRadius, payload, name } = props as {
    cx: number; cy: number; midAngle: number; outerRadius: number;
    payload?: { label?: string }; name?: string;
  };
  const cos = Math.cos(-midAngle * RADIAN);
  const sin = Math.sin(-midAngle * RADIAN);
  const rOut = outerRadius + 14;
  const x = cx + rOut * cos;
  const y = cy + rOut * sin;
  const raw = payload?.label ?? String(name);
  const lines = raw.includes("\n") ? raw.split("\n") : raw.split(" ");
  const lineHeight = 12;
  return (
    <text
      x={x}
      y={y - ((lines.length - 1) * lineHeight) / 2}
      textAnchor={cos > 0.1 ? "start" : cos < -0.1 ? "end" : "middle"}
      dominantBaseline="central"
      className="fill-muted-foreground text-xs"
    >
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : lineHeight}>{line}</tspan>
      ))}
    </text>
  );
}

// Renders each aging slice's count inside the segment, plus the same wrapped
// outer label the outstanding-payments donut uses.
function renderAgingSliceLabel(props: unknown) {
  const { cx, cy, midAngle, innerRadius, outerRadius, value } = props as {
    cx: number; cy: number; midAngle: number; innerRadius: number; outerRadius: number;
    value: number;
  };
  const cos = Math.cos(-midAngle * RADIAN);
  const sin = Math.sin(-midAngle * RADIAN);
  const rMid = (innerRadius + outerRadius) / 2;
  return (
    <g>
      <text
        x={cx + rMid * cos}
        y={cy + rMid * sin}
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-foreground text-xs font-semibold tabular-nums"
      >
        {value}
      </text>
      {renderWrappedSliceLabel(props)}
    </g>
  );
}

interface OverviewProps {
  creators: Creator[];
  userNames: Record<string, string>;
  isActive: boolean;
}

function OverviewTab({ creators, userNames, isActive }: OverviewProps) {
  const { userData } = useUserData();
  const userTz = userData?.timezone || undefined;
  const [allEntries, setAllEntries] = useState<CampaignEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [aging, setAging] = useState({ "0-24h": 0, "1-7d": 0, "7-30d": 0, ">30d": 0 });
  const [viewEntry, setViewEntry] = useState<CampaignEntry | null>(null);
  const [rejectEntry, setRejectEntry] = useState<CampaignEntry | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isActive) {
      unsubRef.current?.();
      unsubRef.current = null;
      return;
    }
    if (unsubRef.current) unsubRef.current();
    const q = query(
      collection(db, "campaign-tracking"),
      where("isArchived", "==", false)
    );
    unsubRef.current = onSnapshot(q, snap => {
      const entries = snap.docs
        .map(d => firestoreToEntry(d.id, d.data() as Record<string, unknown>))
        .filter(e => !(CAMPAIGN_TYPES as readonly string[]).includes(e.type));
      setAllEntries(entries);
      setLoading(false);
      const now = Date.now();
      const result = { "0-24h": 0, "1-7d": 0, "7-30d": 0, ">30d": 0 };
      for (const e of entries.filter(e => e.status === "Awaiting Approval" || e.status === "In Progress")) {
        const ageMs = now - (e.createdTime ? new Date(e.createdTime).getTime() : now);
        const ageDays = ageMs / (1000 * 60 * 60 * 24);
        if (ageDays < 1) result["0-24h"]++;
        else if (ageDays < 7) result["1-7d"]++;
        else if (ageDays < 30) result["7-30d"]++;
        else result[">30d"]++;
      }
      setAging(result);
    });
    return () => { unsubRef.current?.(); };
  }, [isActive]);

  const creatorMap = Object.fromEntries(creators.map(c => [c.creatorID, c.stageName]));
  // Entries whose creator is archived/inactive (absent from the active creator
  // list) must not count toward the outstanding total.
  const activeCreatorIds = new Set(creators.map(c => c.creatorID));

  // Archived-status customs are excluded from every overview section and shown
  // only in the dedicated "Recently Archived" panel (status=Archived while not
  // yet dismissed, i.e. isArchived=false — the query already excludes dismissed).
  // Customs whose creator is archived/inactive are dropped from every section.
  const visibleEntries = allEntries.filter(e => e.status !== "Archived" && activeCreatorIds.has(e.creatorID));
  const recentArchived = allEntries
    .filter(e => e.status === "Archived" && activeCreatorIds.has(e.creatorID))
    .sort((a, b) => new Date(b.lastEditedTime).getTime() - new Date(a.lastEditedTime).getTime());
  const recentArchivedByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, recentArchived.filter(e => e.creatorID === c.creatorID)])
  );
  const recentArchivedCreators = creators.filter(c => (recentArchivedByCreator[c.creatorID]?.length ?? 0) > 0);

  // Awaiting count per creator
  const awaitingByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, visibleEntries.filter(e => e.creatorID === c.creatorID && e.status === "Awaiting Approval").length])
  );

  // In Progress count per creator
  const inProgressByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, visibleEntries.filter(e => e.creatorID === c.creatorID && e.status === "In Progress").length])
  );

  // Outstanding $
  const outstanding = allEntries
    .filter(e => e.status !== "Completed" && activeCreatorIds.has(e.creatorID))
    .reduce((sum, e) => sum + (e.totalAmount - e.amountPaid), 0);

  // Donut slices: outstanding $ per creator, largest first, folded into "Other"
  // past the 4th slice so the series count never exceeds the 5 chart colors.
  const outstandingAmounts = creators
    .map(c => {
      const byChatter = new Map<string, number>();
      for (const e of allEntries) {
        if (e.creatorID !== c.creatorID || e.status === "Completed") continue;
        const diff = e.totalAmount - e.amountPaid;
        if (diff !== 0) byChatter.set(e.createdBy, (byChatter.get(e.createdBy) ?? 0) + diff);
      }
      return {
        name: c.stageName,
        amount: [...byChatter.values()].reduce((sum, v) => sum + v, 0),
        byChatter,
      };
    })
    .filter(d => d.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const sumChatters = (ds: typeof outstandingAmounts) => {
    const merged = new Map<string, number>();
    for (const d of ds) for (const [uid, amt] of d.byChatter) merged.set(uid, (merged.get(uid) ?? 0) + amt);
    return [...merged.entries()].filter(([, amt]) => amt > 0).sort((a, b) => b[1] - a[1]);
  };
  const donutSlices = [
    ...outstandingAmounts.slice(0, 4).map((d, i) => ({
      slice: `creator${i}`, label: d.name, amount: d.amount, chatters: sumChatters([d]),
    })),
    ...(outstandingAmounts.length > 4
      ? [{
          slice: "other",
          label: outstandingAmounts.length === 5 ? outstandingAmounts[4].name : "Other",
          amount: outstandingAmounts.slice(4).reduce((sum, d) => sum + d.amount, 0),
          chatters: sumChatters(outstandingAmounts.slice(4)),
        }]
      : []),
  ];
  const donutConfig = {
    amount: { label: "Outstanding" },
    ...Object.fromEntries(donutSlices.map((s, i) => [s.slice, { label: s.label, color: DONUT_COLORS[i] }])),
  } satisfies ChartConfig;
  const donutData = donutSlices.map(s => ({ ...s, fill: `var(--color-${s.slice})` }));

  // Aging donut: fixed bucket order (ordinal), zero buckets dropped from the pie
  const agingTotal = AGING_BUCKETS.reduce((sum, b) => sum + aging[b], 0);
  const agingConfig = {
    count: { label: "Requests" },
    ...Object.fromEntries(AGING_BUCKETS.map((b, i) => [`b${i}`, { label: AGING_LABELS[b], color: AGING_COLORS[i] }])),
  } satisfies ChartConfig;
  const agingData = AGING_BUCKETS
    .map((b, i) => ({ bucket: `b${i}`, label: AGING_LABELS[b], count: aging[b], fill: `var(--color-b${i})` }))
    .filter(d => d.count > 0);

  // Recently completed (not archived)
  const recentCompleted = allEntries
    .filter(e => e.status === "Completed" && !e.isArchived && activeCreatorIds.has(e.creatorID))
    .sort((a, b) => new Date(b.lastEditedTime).getTime() - new Date(a.lastEditedTime).getTime());
  const recentCompletedByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, recentCompleted.filter(e => e.creatorID === c.creatorID)])
  );
  const recentCompletedCreators = creators.filter(c => (recentCompletedByCreator[c.creatorID]?.length ?? 0) > 0);

  // Outstanding customs (Awaiting + In Progress + Rejected), excluding campaign-only types which have no CR code
  const outstandingEntries = visibleEntries.filter(e =>
    (e.status === "Awaiting Approval" || e.status === "In Progress" || e.status === "Rejected") &&
    !(CAMPAIGN_TYPES as readonly string[]).includes(e.type)
  );
  const outstandingByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, outstandingEntries.filter(e => e.creatorID === c.creatorID)])
  );
  const outstandingKanbanCreators = creators.filter(c => (outstandingByCreator[c.creatorID]?.length ?? 0) > 0);

  // Outstanding payments (any entry with amountPaid < totalAmount), excluding
  // campaign-only types (visibleEntries already drops archived-creator customs).
  const outstandingPaymentEntries = visibleEntries.filter(e =>
    e.amountPaid < e.totalAmount &&
    !(CAMPAIGN_TYPES as readonly string[]).includes(e.type)
  );
  const outstandingPaymentsByCreator = Object.fromEntries(
    creators.map(c => [c.creatorID, outstandingPaymentEntries.filter(e => e.creatorID === c.creatorID)])
  );
  const outstandingPaymentsKanbanCreators = creators.filter(c => (outstandingPaymentsByCreator[c.creatorID]?.length ?? 0) > 0);

  const handleDismiss = async (id: string) => {
    try {
      await apiRequest(`/api/campaign-tracking/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isArchived: true }),
      });
      toast.success("Dismissed");
    } catch {
      toast.error("Failed");
    }
  };

  const handleDismissAll = async () => {
    try {
      await Promise.all(recentCompleted.map(e =>
        apiRequest(`/api/campaign-tracking/${e.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isArchived: true }),
        })
      ));
      toast.success("All dismissed");
    } catch {
      toast.error("Failed to dismiss all");
    }
  };

  const handleDismissAllArchived = async () => {
    try {
      await Promise.all(recentArchived.map(e =>
        apiRequest(`/api/campaign-tracking/${e.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isArchived: true }),
        })
      ));
      toast.success("All dismissed");
    } catch {
      toast.error("Failed to dismiss all");
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-64 rounded-xl" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <CreatorCountCard title="Awaiting Approval" creators={creators} counts={awaitingByCreator} />
        <CreatorCountCard title="In Progress" creators={creators} counts={inProgressByCreator} />
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardDescription>Outstanding Payments</CardDescription>
            {donutData.length === 0 && (
              <CardTitle className="text-2xl font-semibold tabular-nums">{formatAmount(0)}</CardTitle>
            )}
          </CardHeader>
          <CardContent className="flex-1 px-4 pb-0">
            {donutData.length > 0 ? (
              <ChartContainer
                config={donutConfig}
                className="mx-auto aspect-auto h-[160px] w-full [&_.recharts-surface]:overflow-visible"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={
                      <ChartTooltipContent
                        hideLabel
                        formatter={(value, name, item) => {
                          const { fill, chatters = [] } =
                            (item as { payload?: { fill?: string; chatters?: [string, number][] } }).payload ?? {};
                          return (
                            <div className="flex w-full flex-col gap-1">
                              <div className="flex items-center gap-2">
                                <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: fill }} />
                                <span className="text-muted-foreground">
                                  {donutConfig[name as keyof typeof donutConfig]?.label ?? name}
                                </span>
                                <span className="ml-auto font-mono font-medium tabular-nums text-foreground">
                                  {formatAmountWhole(Number(value))}
                                </span>
                              </div>
                              {chatters.map(([uid, amt]) => (
                                <div key={uid} className="flex items-center justify-between gap-4 pl-4 text-muted-foreground">
                                  <span className="truncate">{resolveUserName(uid, userNames)}</span>
                                  <span className="font-mono tabular-nums">{formatAmountWhole(amt)}</span>
                                </div>
                              ))}
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <Pie
                    data={donutData}
                    dataKey="amount"
                    nameKey="slice"
                    innerRadius={48}
                    outerRadius={62}
                    strokeWidth={2}
                    stroke="var(--card)"
                    labelLine={false}
                    label={renderWrappedSliceLabel}
                  >
                    <RechartsLabel
                      content={({ viewBox }) => {
                        if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                          return (
                            <text
                              x={viewBox.cx}
                              y={viewBox.cy}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className="fill-foreground text-base font-bold"
                            >
                              {formatAmountWhole(outstanding)}
                            </text>
                          );
                        }
                      }}
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>
            ) : (
              <p className="text-sm text-zinc-400">Nothing outstanding.</p>
            )}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardDescription>Pending Requests</CardDescription>
            {agingTotal === 0 && (
              <CardTitle className="text-2xl font-semibold tabular-nums">0</CardTitle>
            )}
            {aging[">30d"] > 0 && (
              <CardAction>
                <Badge variant="destructive" className="tabular-nums">{aging[">30d"]} over 30d</Badge>
              </CardAction>
            )}
          </CardHeader>
          <CardContent className="flex-1 px-4 pb-0">
            {agingTotal > 0 ? (
              <ChartContainer
                config={agingConfig}
                className="mx-auto aspect-auto h-[190px] w-full [&_.recharts-surface]:overflow-visible"
              >
                <PieChart>
                  <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={agingData}
                    dataKey="count"
                    nameKey="bucket"
                    innerRadius={34}
                    outerRadius={52}
                    strokeWidth={2}
                    stroke="var(--card)"
                    labelLine={false}
                    label={renderAgingSliceLabel}
                  >
                    <RechartsLabel
                      content={({ viewBox }) => {
                        if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                          return (
                            <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="central">
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy || 0) - 5}
                                className="fill-foreground text-base font-bold tabular-nums"
                              >
                                {agingTotal}
                              </tspan>
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy || 0) + 11}
                                className="fill-muted-foreground text-[10px]"
                              >
                                Total
                              </tspan>
                            </text>
                          );
                        }
                      }}
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>
            ) : (
              <p className="text-sm text-zinc-400">Nothing pending.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recently Completed / Recently Archived */}
      {(recentCompleted.length > 0 || recentArchived.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {recentCompleted.length > 0 && (
            <Card className="gap-4 py-4 border-green-500/30 bg-green-500/5">
              <CardHeader className="px-4">
                <CardTitle className="text-sm font-semibold text-green-400">Recently Completed</CardTitle>
                <CardAction>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleDismissAll}>
                    Dismiss All
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="px-4">
              <KanbanBoard>
                {recentCompletedCreators.map(creator => (
                  <KanbanColumn key={creator.creatorID} creator={creator} count={recentCompletedByCreator[creator.creatorID].length}>
                    {recentCompletedByCreator[creator.creatorID].map(e => (
                      <div
                        key={e.id}
                        className="flex items-center gap-2 rounded-md border-l-2 py-1.5 pl-2 pr-1.5"
                        style={{ background: "rgba(255,255,255,0.04)", borderLeftColor: "rgba(255,255,255,0.14)" }}
                      >
                        <div className="flex flex-col min-w-0 flex-1">
                          <button
                            onClick={() => setViewEntry(e)}
                            className="text-left truncate font-mono text-xs font-medium text-zinc-200 hover:text-white hover:underline underline-offset-2 transition-colors"
                          >
                            {e.CR}
                          </button>
                          <span className="text-[10px] text-zinc-500">{formatInTimezone(e.lastEditedTime, userTz)}</span>
                        </div>
                        <Button size="sm" variant="outline" className="h-6 shrink-0 text-[10px]" onClick={() => handleDismiss(e.id)}>
                          Dismiss
                        </Button>
                      </div>
                    ))}
                  </KanbanColumn>
                ))}
              </KanbanBoard>
              </CardContent>
            </Card>
          )}
          {recentArchived.length > 0 && (
            <Card className="gap-4 py-4 border-orange-500/30 bg-orange-500/5">
              <CardHeader className="px-4">
                <CardTitle className="text-sm font-semibold text-orange-400">Recently Archived</CardTitle>
                <CardAction>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={handleDismissAllArchived}>
                    Dismiss All
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent className="px-4">
              <KanbanBoard>
                {recentArchivedCreators.map(creator => (
                  <KanbanColumn key={creator.creatorID} creator={creator} count={recentArchivedByCreator[creator.creatorID].length}>
                    {recentArchivedByCreator[creator.creatorID].map(e => (
                      <div
                        key={e.id}
                        className="flex items-center gap-2 rounded-md border-l-2 py-1.5 pl-2 pr-1.5"
                        style={{ background: "rgba(249,115,22,0.06)", borderLeftColor: "rgba(249,115,22,0.4)" }}
                      >
                        <div className="flex flex-col min-w-0 flex-1">
                          <button
                            onClick={() => setViewEntry(e)}
                            className="text-left truncate font-mono text-xs font-medium text-zinc-200 hover:text-white hover:underline underline-offset-2 transition-colors"
                          >
                            {e.CR}
                          </button>
                          <span className="text-[10px] text-zinc-500">{formatInTimezone(e.lastEditedTime, userTz)}</span>
                        </div>
                        <Button size="sm" variant="outline" className="h-6 shrink-0 text-[10px]" onClick={() => handleDismiss(e.id)}>
                          Dismiss
                        </Button>
                      </div>
                    ))}
                  </KanbanColumn>
                ))}
              </KanbanBoard>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Outstanding Customs */}
      {outstandingEntries.length > 0 && (
        <Card className="gap-4 py-4 border-blue-500/30 bg-blue-500/5">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-semibold text-blue-400">Outstanding Customs</CardTitle>
            <CardAction>
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                {(["Awaiting Approval", "In Progress", "Rejected"] as CRStatus[]).map(s => (
                  <span key={s} className="flex items-center gap-1.5">
                    <StatusDot status={s} />
                    {s}
                  </span>
                ))}
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="px-4">
            <KanbanBoard>
            {outstandingKanbanCreators.map(creator => (
              <KanbanColumn key={creator.creatorID} creator={creator} count={outstandingByCreator[creator.creatorID].length}>
                {outstandingByCreator[creator.creatorID].map(e => (
                  <button
                    key={e.id}
                    onClick={() => setViewEntry(e)}
                    className="flex items-center gap-2 text-left rounded-md border-l-2 py-1.5 pl-2 pr-1.5 transition-all hover:brightness-110 active:scale-[0.98]"
                    style={{ background: "rgba(255,255,255,0.04)", borderLeftColor: "rgba(255,255,255,0.14)" }}
                  >
                    <StatusDot status={e.status} />
                    <span className="flex-1 min-w-0 truncate font-mono text-xs font-medium text-zinc-200">{e.CR}</span>
                  </button>
                ))}
              </KanbanColumn>
            ))}
            </KanbanBoard>
          </CardContent>
        </Card>
      )}

      {/* Outstanding Payments */}
      {outstandingPaymentEntries.length > 0 && (
        <Card className="gap-4 py-4 border-red-500/30 bg-red-500/5">
          <CardHeader className="px-4">
            <CardTitle className="text-sm font-semibold text-red-400">Outstanding Payments</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
          <KanbanBoard>
            {outstandingPaymentsKanbanCreators.map(creator => (
              <KanbanColumn key={creator.creatorID} creator={creator} count={outstandingPaymentsByCreator[creator.creatorID].length}>
                {outstandingPaymentsByCreator[creator.creatorID].map(e => (
                  <button
                    key={e.id}
                    onClick={() => setViewEntry(e)}
                    className="flex items-center gap-2 text-left rounded-md border-l-2 py-1.5 pl-2 pr-1.5 transition-all hover:brightness-110 active:scale-[0.98]"
                    style={{ background: "rgba(255,255,255,0.04)", borderLeftColor: "rgba(255,255,255,0.14)" }}
                  >
                    <StatusDot status={e.status} />
                    <span className="flex-1 min-w-0 truncate font-mono text-xs font-medium text-zinc-200">{e.CR}</span>
                    <span className="shrink-0 text-[10px] font-medium text-red-400">{formatAmount(e.totalAmount - e.amountPaid)}</span>
                  </button>
                ))}
              </KanbanColumn>
            ))}
          </KanbanBoard>
          </CardContent>
        </Card>
      )}

      {viewEntry && (
        <ManagerViewCard
          entry={viewEntry}
          creatorName={creatorMap[viewEntry.creatorID] ?? viewEntry.creatorID}
          userNames={userNames}
          onClose={() => setViewEntry(null)}
          onSaved={() => setViewEntry(null)}
          onReject={e => { setViewEntry(null); setRejectEntry(e); }}
        />
      )}
      {rejectEntry && (
        <RejectDialog
          entry={rejectEntry}
          onClose={() => setRejectEntry(null)}
          onRejected={() => setRejectEntry(null)}
        />
      )}
    </div>
  );
}

function CreatorCountCard({ title, creators, counts }: {
  title: string;
  creators: Creator[];
  counts: Record<string, number>;
}) {
  const total = creators.reduce((sum, c) => sum + (counts[c.creatorID] ?? 0), 0);
  const nonzero = creators
    .map(c => ({ ...c, count: counts[c.creatorID] ?? 0 }))
    .filter(c => c.count > 0)
    .sort((a, b) => b.count - a.count);
  const top = nonzero.slice(0, 3);
  const rest = nonzero.slice(3);
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums">{total}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 px-4">
        {top.map(c => (
          <div key={c.creatorID} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-1.5 text-zinc-400">
              <CreatorAvatar
                creatorId={c.creatorID}
                name={c.stageName}
                photoURL={c.photoURL}
                className="size-4 text-[8px]"
              />
              <span className="truncate">{c.stageName}</span>
            </span>
            <Badge variant="secondary" className="tabular-nums">{c.count}</Badge>
          </div>
        ))}
        {rest.length > 0 && (
          <p className="text-xs text-zinc-400">
            +{rest.reduce((sum, c) => sum + c.count, 0)} more on {rest.length} other creator{rest.length === 1 ? "" : "s"}
          </p>
        )}
        {top.length === 0 && <p className="text-sm text-zinc-400">None</p>}
      </CardContent>
    </Card>
  );
}

// ─── New Entry Wizard ─────────────────────────────────────────────────────────

interface NewEntryWizardProps {
  creators: Creator[];
  onClose: () => void;
  onCreated: () => void;
}

function NewEntryWizard({ creators, onClose, onCreated }: NewEntryWizardProps) {
  const { userData } = useUserData();
  const [step, setStep] = useState(1);
  const [type, setType] = useState<CRType | "">("");
  const [form, setForm] = useState<Record<string, string>>({
    creatorID: "", fanName: "", profileLink: "", description: "",
    length: "", totalAmount: "", amountPaid: "",
    address: "", socialUsername: "", socialPlatform: "", callType: "", dueDate: "", dueTime: "",
    // Filled from the selected creator below: a due date belongs to the

    // creator's day, so the staff viewer's zone is never the right default.

    dueDateTimezone: "",
  });
  const [submitting, setSubmitting] = useState(false);
  // The fan is picked from the fan base first; the picker owns name + link.
  const [fan, setFan] = useState<FanPickValue>(EMPTY_FAN_PICK);
  // Which of the creator's accounts (its own, or a sub-account) the fan is on.
  const [accountId, setAccountId] = useState("");
  const wizardAccount = useWizardAccount(form.creatorID, accountId);

  const setField = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [k]: e.target.value }));
  const setVal = (k: string) => (v: string) => setForm(prev => ({ ...prev, [k]: v }));
  const setFanPick = (value: FanPickValue) => {
    setFan(value);
    setForm(prev => ({ ...prev, fanName: value.fanName, profileLink: value.profileLink }));
  };
  // The create route refuses anything less; say so before Next, not after Submit.
  const canAdvanceStep2 =
    !!form.creatorID && !!wizardAccount.account && isFanPickComplete(fan, wizardAccount.platform) &&
    !!form.description.trim() && Number(form.totalAmount) > 0;
  const setCreator = (creatorID: string) => {
    const creator = creators.find(c => c.creatorID === creatorID);
    setAccountId("");
    setForm(prev => ({
      ...prev,
      creatorID,
      dueDateTimezone: creator?.defaultTimezone ?? prev.dueDateTimezone,
    }));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const { dueTime, ...formToSave } = form;
      const saveDueDate = formToSave.dueDate
        ? (type === "Call" && dueTime ? `${formToSave.dueDate}T${dueTime}` : formToSave.dueDate)
        : "";
      const res = await apiRequest("/api/campaign-tracking/create", {
        method: "POST",
        body: JSON.stringify({ ...formToSave, dueDate: saveDueDate || null, accountId: wizardAccount.account?.creatorID, type, totalAmount: Number(form.totalAmount), amountPaid: Number(form.amountPaid || 0) }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error ?? "Failed"); }
      toast.success("Entry created");
      onCreated();
      onClose();
    } catch (err: unknown) {
      toast.error((err as Error).message ?? "Failed to create entry");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = "w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-500";

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{step === 1 ? "New Custom Request" : step === 2 ? "Enter Details" : "Confirm Entry"}</DialogTitle>
        </DialogHeader>
        {step === 1 && (
          <div className="flex flex-col gap-3 py-4">
            {(["CR", "Call", "Item"] as CRType[]).map(t => (
              <Button
                key={t}
                variant={type === t ? "default" : "outline"}
                className="w-full justify-start"
                onClick={() => setType(t)}
              >
                {t === "CR" ? "Custom Request" : t}
              </Button>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => setStep(s => s + 1)} disabled={!type}>Next</Button>
            </div>
          </div>
        )}
        {step === 2 && type && (
          <div className="-ml-1 -mr-3 flex max-h-[60vh] flex-col gap-3 overflow-y-auto py-4 pl-1 pr-3">
            <Field label="Creator">
              <Select value={form.creatorID} onValueChange={setCreator}>
                <SelectTrigger className="w-full rounded-lg bg-zinc-800 border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700/60">
                  <SelectValue placeholder="Select creator..." />
                </SelectTrigger>
                <SelectContent>
                  {creators.map(c => <SelectItem key={c.creatorID} value={c.creatorID}>{c.stageName}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <CustomAccountField wizard={wizardAccount} value={accountId} onChange={setAccountId} />
            {!wizardAccount.needsChoice || wizardAccount.account ? (
              <FanPicker
                creatorId={form.creatorID}
                accountId={wizardAccount.account?.creatorID}
                platform={wizardAccount.platform}
                value={fan}
                onChange={setFanPick}
                inputClass={inputClass}
              />
            ) : null}
            <Field label="Description"><textarea value={form.description} onChange={setField("description")} rows={3} required className={`${inputClass} resize-none`} /></Field>
            {(type === "CR" || type === "Call") && <Field label="Length"><input value={form.length} onChange={setField("length")} className={inputClass} /></Field>}
            {type === "Item" && <Field label="Address"><input value={form.address} onChange={setField("address")} className={inputClass} /></Field>}
            <Field label={type === "Call" ? "Call Time" : "Due Date"}>
              {type === "Call" ? (
                <div className="flex gap-2">
                  <DatePickerInput
                    value={form.dueDate}
                    onChange={v => setForm(prev => ({ ...prev, dueDate: v }))}
                    className={inputClass}
                  />
                  <input
                    type="time"
                    value={form.dueTime}
                    onChange={e => setForm(prev => ({ ...prev, dueTime: e.target.value }))}
                    className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-zinc-500 [color-scheme:dark]"
                  />
                </div>
              ) : (
                <DatePickerInput
                  value={form.dueDate}
                  onChange={v => setForm(prev => ({ ...prev, dueDate: v }))}
                  className={inputClass}
                />
              )}
            </Field>
            <Field label="Due Date Timezone">
              <Select value={form.dueDateTimezone} onValueChange={setVal("dueDateTimezone")}>
                <SelectTrigger className="w-full rounded-lg bg-zinc-800 border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700/60"><SelectValue placeholder="Select timezone..." /></SelectTrigger>
                <SelectContent>
                  {COMMON_TIMEZONES.map(tz => <SelectItem key={tz.value} value={tz.value}>{tz.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            {type === "Call" && <>
              <Field label="Call Type">
                <Select value={form.callType} onValueChange={setVal("callType")}>
                  <SelectTrigger className="w-full rounded-lg bg-zinc-800 border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700/60">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    {(["Clean Video", "Clean Voice", "NSFW Video", "NSFW Voice"] as CallType[]).map(ct => <SelectItem key={ct} value={ct}>{ct}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Social Platform"><input value={form.socialPlatform} onChange={setField("socialPlatform")} className={inputClass} /></Field>
              <Field label="Social Username"><input value={form.socialUsername} onChange={setField("socialUsername")} className={inputClass} /></Field>
            </>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Total Amount"><input type="number" value={form.totalAmount} onChange={setField("totalAmount")} required className={inputClass} /></Field>
              <Field label="Amount Paid"><input type="number" value={form.amountPaid} onChange={setField("amountPaid")} className={inputClass} /></Field>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep(s => s - 1)}>Back</Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={() => setStep(s => s + 1)} disabled={!canAdvanceStep2}>Next</Button>
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="flex flex-col gap-2 py-4 text-sm">
            <p className="text-zinc-400 mb-3">Please confirm the details below are correct before submitting.</p>
            {[["Type", type === "CR" ? "Custom Request" : type], ["Creator", creators.find(c => c.creatorID === form.creatorID)?.stageName ?? ""], ...(showAccountSummary(wizardAccount) ? [["Account", accountSummary(wizardAccount.account) ?? ""]] : []), ["Fan Name", form.fanName], ["Description", truncate(form.description, 120)], ["Total Amount", `$${form.totalAmount}`], ["Amount Paid", `$${form.amountPaid || "0"}`]].map(([l, v]) => (
              <div key={l} className="flex justify-between gap-4"><span className="text-zinc-500 shrink-0">{l}</span><span className="text-right text-zinc-200">{v}</span></div>
            ))}
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setStep(s => s - 1)}>Back</Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button onClick={handleSubmit} disabled={submitting}>{submitting ? "Submitting..." : "Submit"}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Manager Creator Table ────────────────────────────────────────────────────

interface ManagerTableProps {
  creatorID: string;
  creatorName: string;
  creators: Creator[];
  userNames: Record<string, string>;
  isActive: boolean;
}

function ManagerCreatorTable({ creatorID, creatorName, creators, userNames, isActive }: ManagerTableProps) {
  const [entries, setEntries] = useState<CampaignEntry[]>([]);
  const [typeFilter, setTypeFilter] = useState<Set<CRType>>(new Set(["CR", "Call", "Item"]));
  const [showCompleted, setShowCompleted] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [viewEntry, setViewEntry] = useState<CampaignEntry | null>(null);
  const [rejectEntry, setRejectEntry] = useState<CampaignEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampaignEntry | null>(null);
  const [archiveEntry, setArchiveEntry] = useState<CampaignEntry | null>(null);
  const [unarchiveEntry, setUnarchiveEntry] = useState<CampaignEntry | null>(null);
  const [transferEntry, setTransferEntry] = useState<CampaignEntry | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const unsubRef = useRef<(() => void) | null>(null);

  const subscribe = useCallback(() => {
    if (unsubRef.current) unsubRef.current();
    // Archived is always loaded so it stays searchable and available to the
    // Archived badge without a re-subscribe.
    const statusFilter: CRStatus[] = showCompleted
      ? ["Awaiting Approval", "In Progress", "Rejected", "Completed", "Archived"]
      : ["Awaiting Approval", "In Progress", "Rejected", "Archived"];

    const q = query(
      collection(db, "campaign-tracking"),
      where("creatorID", "==", creatorID),
      where("status", "in", statusFilter)
    );
    unsubRef.current = onSnapshot(q, snap => {
      const docs = snap.docs
        .map(d => firestoreToEntry(d.id, d.data() as Record<string, unknown>))
        .filter(e => !(CAMPAIGN_TYPES as readonly string[]).includes(e.type));
      setEntries(sortByStatus(docs));
    });
  }, [creatorID, showCompleted]);

  useEffect(() => {
    if (!isActive) {
      unsubRef.current?.();
      unsubRef.current = null;
      return;
    }
    subscribe();
    return () => { unsubRef.current?.(); };
  }, [isActive, subscribe]);

  const searchLower = searchQuery.toLowerCase();
  const matchesSearch = (e: CampaignEntry) =>
    e.CR.toLowerCase().includes(searchLower) ||
    e.fanName.toLowerCase().includes(searchLower) ||
    e.profileLink.toLowerCase().includes(searchLower) ||
    (userNames[e.createdBy] ?? e.createdBy).toLowerCase().includes(searchLower);
  const displayed = searchLower
    ? entries.filter(matchesSearch)
    : archivedOnly
      ? entries.filter(e => e.status === "Archived")
      : entries.filter(e => e.status !== "Archived" && typeFilter.has(e.type));

  const toggleType = (t: CRType) => setTypeFilter(prev => {
    const next = new Set(prev);
    next.has(t) ? next.delete(t) : next.add(t);
    return next;
  });

  const doArchive = async () => {
    if (!archiveEntry) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${archiveEntry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Archived", totalAmount: archiveEntry.amountPaid, isArchived: false }),
      });
      toast.success("Archived");
    } catch { toast.error("Failed to archive"); }
    setActionLoading(false);
    setArchiveEntry(null);
  };

  const doUnarchive = async () => {
    if (!unarchiveEntry) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${unarchiveEntry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "In Progress", isArchived: false }),
      });
      toast.success("Unarchived");
    } catch { toast.error("Failed to unarchive"); }
    setActionLoading(false);
    setUnarchiveEntry(null);
  };

  const handleMarkComplete = async (e: CampaignEntry) => {
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${e.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Completed" }),
      });
      toast.success("Marked as completed");
    } catch { toast.error("Failed"); }
    setActionLoading(false);
  };

  const handleMarkIncomplete = async (e: CampaignEntry) => {
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${e.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Awaiting Approval" }),
      });
      toast.success("Marked as awaiting approval");
    } catch { toast.error("Failed"); }
    setActionLoading(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("Deleted");
    } catch { toast.error("Failed to delete"); }
    setDeleteTarget(null);
    setActionLoading(false);
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-2">
          {(["CR", "Call", "Item"] as CRType[]).map(t => (
            <Badge
              key={t}
              variant={!archivedOnly && typeFilter.has(t) ? "default" : "outline"}
              onClick={() => { if (!archivedOnly) toggleType(t); }}
              role="button"
              tabIndex={archivedOnly ? -1 : 0}
              aria-pressed={!archivedOnly && typeFilter.has(t)}
              onKeyDown={e => {
                if (archivedOnly) return;
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleType(t); }
              }}
              className={archivedOnly ? "opacity-40 pointer-events-none select-none" : "cursor-pointer select-none"}
            >
              {TYPE_LABELS[t]}
            </Badge>
          ))}
          <Badge
            variant={archivedOnly ? "destructive" : "outline"}
            onClick={() => setArchivedOnly(v => !v)}
            role="button"
            tabIndex={0}
            aria-pressed={archivedOnly}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setArchivedOnly(v => !v); }
            }}
            className="cursor-pointer select-none"
          >
            Archived
          </Badge>
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search for CR Code, Fans, Profile Links, Users..."
            className="pl-8 h-8 text-xs bg-zinc-800 border-zinc-700"
          />
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Switch checked={showCompleted} onCheckedChange={setShowCompleted} id={`mgr-show-completed-${creatorID}`} disabled={archivedOnly} />
          <label htmlFor={`mgr-show-completed-${creatorID}`} className={archivedOnly ? "text-sm text-zinc-400 cursor-not-allowed" : "text-sm text-zinc-400 cursor-pointer"}>Show Completed</label>
          <Button size="sm" onClick={() => setShowNew(true)}><Plus className="w-4 h-4 mr-1" /> New</Button>
        </div>
      </div>

      {displayed.length === 0 ? (
        <p className="text-sm text-zinc-400">No custom requests found.</p>
      ) : (
        <div className="rounded-lg border overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>CR</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Fan Name</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Created By</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayed.map(entry => (
                <TableRow key={entry.id}>
                  <TableCell className="font-mono text-sm">{entry.CR}</TableCell>
                  <TableCell className="text-sm">{TYPE_LABELS[entry.type]}</TableCell>
                  <TableCell><StatusBadge status={entry.status} /></TableCell>
                  <TableCell>
                    {entry.priority ? (
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_COLORS[entry.priority]}`}>
                        {entry.priority}
                      </span>
                    ) : <span className="text-zinc-400 text-xs">—</span>}
                  </TableCell>
                  <TableCell className="text-sm text-zinc-400">
                    {formatDueDate(entry.dueDate)}
                  </TableCell>
                  <TableCell className="text-sm">{entry.fanName}</TableCell>
                  <TableCell className={`text-sm font-medium ${entry.amountPaid < entry.totalAmount ? "text-red-400" : "text-green-400"}`}>{formatAmount(entry.amountPaid)}</TableCell>
                  <TableCell className="text-sm">{formatAmount(entry.totalAmount)}</TableCell>
                  <TableCell className="text-sm text-zinc-400">{resolveUserName(entry.createdBy, userNames)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Row actions"><MoreHorizontal className="w-4 h-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setViewEntry(entry)}>View</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {entry.status !== "Completed" ? (
                          <DropdownMenuItem onClick={() => handleMarkComplete(entry)} disabled={actionLoading}>
                            <Check className="w-4 h-4 mr-2" /> Mark as Complete
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => handleMarkIncomplete(entry)} disabled={actionLoading}>
                            Mark as Incomplete
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setTransferEntry(entry)}>Transfer</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {entry.status === "Archived" ? (
                          <DropdownMenuItem onClick={() => setUnarchiveEntry(entry)}>Unarchive</DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => setArchiveEntry(entry)}>Archive</DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => setDeleteTarget(entry)}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {showNew && <NewEntryWizard creators={creators} onClose={() => setShowNew(false)} onCreated={() => {}} />}

      {viewEntry && (
        <ManagerViewCard
          entry={viewEntry}
          creatorName={creatorName}
          userNames={userNames}
          onClose={() => setViewEntry(null)}
          onSaved={() => setViewEntry(null)}
          onReject={e => { setViewEntry(null); setRejectEntry(e); }}
        />
      )}

      {rejectEntry && (
        <RejectDialog
          entry={rejectEntry}
          onClose={() => setRejectEntry(null)}
          onRejected={() => setRejectEntry(null)}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.CR}?</AlertDialogTitle>
            <AlertDialogDescription>This action is permanent and cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={actionLoading}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {transferEntry && (
        <TransferDialog
          entryId={transferEntry.id}
          currentOwnerUid={transferEntry.createdBy}
          onClose={() => setTransferEntry(null)}
        />
      )}
      {archiveEntry && (
        <ConfirmDialog
          title="Archive Custom"
          description={ARCHIVE_CR_TEXT}
          onConfirm={doArchive}
          onClose={() => setArchiveEntry(null)}
          loading={actionLoading}
        />
      )}
      {unarchiveEntry && (
        <ConfirmDialog
          title="Unarchive Custom"
          description={UNARCHIVE_CR_TEXT}
          onConfirm={doUnarchive}
          onClose={() => setUnarchiveEntry(null)}
          loading={actionLoading}
        />
      )}
    </div>
  );
}

// ─── Chat Agent Table ─────────────────────────────────────────────────────────

interface ChatAgentTableProps {
  agentUid: string;
  agentName: string;
  creators: Creator[];
  userNames: Record<string, string>;
  isActive: boolean;
}

function ChatAgentTable({ agentUid, agentName, creators, userNames, isActive }: ChatAgentTableProps) {
  const [entries, setEntries] = useState<CampaignEntry[]>([]);
  const [typeFilter, setTypeFilter] = useState<Set<CRType>>(new Set(["CR", "Call", "Item"]));
  const [showCompleted, setShowCompleted] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [viewEntry, setViewEntry] = useState<CampaignEntry | null>(null);
  const [rejectEntry, setRejectEntry] = useState<CampaignEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampaignEntry | null>(null);
  const [archiveEntry, setArchiveEntry] = useState<CampaignEntry | null>(null);
  const [unarchiveEntry, setUnarchiveEntry] = useState<CampaignEntry | null>(null);
  const [transferEntry, setTransferEntry] = useState<CampaignEntry | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const unsubRef = useRef<(() => void) | null>(null);

  const creatorMap = useMemo(
    () => Object.fromEntries(creators.map(c => [c.creatorID, c.stageName])),
    [creators]
  );
  // Entries are queried by createdBy only, so they can include customs for
  // archived creators (absent from the active `creators` list). Those must be
  // hidden from every view here.
  const activeCreatorIds = useMemo(() => new Set(creators.map(c => c.creatorID)), [creators]);

  useEffect(() => {
    if (!isActive) {
      unsubRef.current?.();
      unsubRef.current = null;
      return;
    }
    if (unsubRef.current) unsubRef.current();
    // Single-field equality query — no composite index required. Status is
    // filtered client-side so the Show Completed toggle needs no re-subscribe.
    const q = query(
      collection(db, "campaign-tracking"),
      where("createdBy", "==", agentUid)
    );
    unsubRef.current = onSnapshot(q, snap => {
      const docs = snap.docs
        .map(d => firestoreToEntry(d.id, d.data() as Record<string, unknown>))
        .filter(e => !(CAMPAIGN_TYPES as readonly string[]).includes(e.type));
      setEntries(sortByStatus(docs));
    });
    return () => { unsubRef.current?.(); };
  }, [isActive, agentUid]);

  const searchLower = searchQuery.toLowerCase();
  const matchesSearch = (e: CampaignEntry) =>
    e.CR.toLowerCase().includes(searchLower) ||
    e.fanName.toLowerCase().includes(searchLower) ||
    e.profileLink.toLowerCase().includes(searchLower) ||
    (creatorMap[e.creatorID] ?? e.creatorID).toLowerCase().includes(searchLower);
  const visibleEntries = entries.filter(e => activeCreatorIds.has(e.creatorID));
  const displayed = searchLower
    ? visibleEntries.filter(matchesSearch)
    : archivedOnly
      ? visibleEntries.filter(e => e.status === "Archived")
      : visibleEntries.filter(e => e.status !== "Archived" && typeFilter.has(e.type) && (showCompleted || e.status !== "Completed"));

  const toggleType = (t: CRType) => setTypeFilter(prev => {
    const next = new Set(prev);
    next.has(t) ? next.delete(t) : next.add(t);
    return next;
  });

  const doArchive = async () => {
    if (!archiveEntry) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${archiveEntry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Archived", totalAmount: archiveEntry.amountPaid, isArchived: false }),
      });
      toast.success("Archived");
    } catch { toast.error("Failed to archive"); }
    setActionLoading(false);
    setArchiveEntry(null);
  };

  const doUnarchive = async () => {
    if (!unarchiveEntry) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${unarchiveEntry.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "In Progress", isArchived: false }),
      });
      toast.success("Unarchived");
    } catch { toast.error("Failed to unarchive"); }
    setActionLoading(false);
    setUnarchiveEntry(null);
  };

  const handleMarkComplete = async (e: CampaignEntry) => {
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${e.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Completed" }),
      });
      toast.success("Marked as completed");
    } catch { toast.error("Failed"); }
    setActionLoading(false);
  };

  const handleMarkIncomplete = async (e: CampaignEntry) => {
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${e.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Awaiting Approval" }),
      });
      toast.success("Marked as awaiting approval");
    } catch { toast.error("Failed"); }
    setActionLoading(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setActionLoading(true);
    try {
      await apiRequest(`/api/campaign-tracking/${deleteTarget.id}`, { method: "DELETE" });
      toast.success("Deleted");
    } catch { toast.error("Failed to delete"); }
    setDeleteTarget(null);
    setActionLoading(false);
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex gap-2">
          {(["CR", "Call", "Item"] as CRType[]).map(t => (
            <Badge
              key={t}
              variant={!archivedOnly && typeFilter.has(t) ? "default" : "outline"}
              onClick={() => { if (!archivedOnly) toggleType(t); }}
              role="button"
              tabIndex={archivedOnly ? -1 : 0}
              aria-pressed={!archivedOnly && typeFilter.has(t)}
              onKeyDown={e => {
                if (archivedOnly) return;
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleType(t); }
              }}
              className={archivedOnly ? "opacity-40 pointer-events-none select-none" : "cursor-pointer select-none"}
            >
              {TYPE_LABELS[t]}
            </Badge>
          ))}
          <Badge
            variant={archivedOnly ? "destructive" : "outline"}
            onClick={() => setArchivedOnly(v => !v)}
            role="button"
            tabIndex={0}
            aria-pressed={archivedOnly}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setArchivedOnly(v => !v); }
            }}
            className="cursor-pointer select-none"
          >
            Archived
          </Badge>
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search for CR Code, Fans, Profile Links, Creators..."
            className="pl-8 h-8 text-xs bg-zinc-800 border-zinc-700"
          />
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Switch checked={showCompleted} onCheckedChange={setShowCompleted} id={`agent-show-completed-${agentUid}`} disabled={archivedOnly} />
          <label htmlFor={`agent-show-completed-${agentUid}`} className={archivedOnly ? "text-sm text-zinc-400 cursor-not-allowed" : "text-sm text-zinc-400 cursor-pointer"}>Show Completed</label>
        </div>
      </div>

      {displayed.length === 0 ? (
        <p className="text-sm text-zinc-400">No custom requests found for {agentName}.</p>
      ) : (
        <div className="rounded-lg border overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>CR</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Creator</TableHead>
                <TableHead>Fan Name</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead>Total</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayed.map(entry => (
                <TableRow key={entry.id}>
                  <TableCell className="font-mono text-sm">{entry.CR}</TableCell>
                  <TableCell className="text-sm">{TYPE_LABELS[entry.type]}</TableCell>
                  <TableCell><StatusBadge status={entry.status} /></TableCell>
                  <TableCell>
                    {entry.priority ? (
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_COLORS[entry.priority]}`}>
                        {entry.priority}
                      </span>
                    ) : <span className="text-zinc-400 text-xs">—</span>}
                  </TableCell>
                  <TableCell className="text-sm text-zinc-400">
                    {formatDueDate(entry.dueDate)}
                  </TableCell>
                  <TableCell className="text-sm">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <CreatorAvatar creatorId={entry.creatorID} className="size-4 text-[8px]" />
                      <span className="truncate">{creatorMap[entry.creatorID] ?? entry.creatorID}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">{entry.fanName}</TableCell>
                  <TableCell className={`text-sm font-medium ${entry.amountPaid < entry.totalAmount ? "text-red-400" : "text-green-400"}`}>{formatAmount(entry.amountPaid)}</TableCell>
                  <TableCell className="text-sm">{formatAmount(entry.totalAmount)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Row actions"><MoreHorizontal className="w-4 h-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setViewEntry(entry)}>View</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {entry.status !== "Completed" ? (
                          <DropdownMenuItem onClick={() => handleMarkComplete(entry)} disabled={actionLoading}>
                            <Check className="w-4 h-4 mr-2" /> Mark as Complete
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => handleMarkIncomplete(entry)} disabled={actionLoading}>
                            Mark as Incomplete
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => setTransferEntry(entry)}>Transfer</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {entry.status === "Archived" ? (
                          <DropdownMenuItem onClick={() => setUnarchiveEntry(entry)}>Unarchive</DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => setArchiveEntry(entry)}>Archive</DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => setDeleteTarget(entry)}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {viewEntry && (
        <ManagerViewCard
          entry={viewEntry}
          creatorName={creatorMap[viewEntry.creatorID] ?? viewEntry.creatorID}
          userNames={userNames}
          onClose={() => setViewEntry(null)}
          onSaved={() => setViewEntry(null)}
          onReject={e => { setViewEntry(null); setRejectEntry(e); }}
        />
      )}

      {rejectEntry && (
        <RejectDialog
          entry={rejectEntry}
          onClose={() => setRejectEntry(null)}
          onRejected={() => setRejectEntry(null)}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.CR}?</AlertDialogTitle>
            <AlertDialogDescription>This action is permanent and cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionLoading}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={actionLoading}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {transferEntry && (
        <TransferDialog
          entryId={transferEntry.id}
          currentOwnerUid={transferEntry.createdBy}
          onClose={() => setTransferEntry(null)}
        />
      )}
      {archiveEntry && (
        <ConfirmDialog
          title="Archive Custom"
          description={ARCHIVE_CR_TEXT}
          onConfirm={doArchive}
          onClose={() => setArchiveEntry(null)}
          loading={actionLoading}
        />
      )}
      {unarchiveEntry && (
        <ConfirmDialog
          title="Unarchive Custom"
          description={UNARCHIVE_CR_TEXT}
          onConfirm={doUnarchive}
          onClose={() => setUnarchiveEntry(null)}
          loading={actionLoading}
        />
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

// A single selection drives both dropdowns: only one of "creator" / "agent"
// can be active at a time, so selecting from one resets the other to '-'.
type Selection =
  | { kind: "overview" }
  | { kind: "creator"; id: string }
  | { kind: "agent"; uid: string };

const NONE_VALUE = "__none__";

export default function ManagerCustomRequestsPage() {
  const creators = useContentCreators();
  const { names: userNames } = useUserName();
  const { users: basicUsers } = useBasicUsers();
  const [selection, setSelection] = useState<Selection>({ kind: "overview" });
  const [loadedCreators, setLoadedCreators] = useState<Set<string>>(() => new Set(["overview"]));
  const [loadedAgents, setLoadedAgents] = useState<Set<string>>(() => new Set());

  // Chat agents = active, non-archived users in the 'CA' group.
  const chatAgents = useMemo(
    () =>
      basicUsers
        .filter(u => !u.isArchived && u.groups.includes("CA"))
        .map(u => ({
          uid: u.uid,
          name: u.displayName || `${u.firstName} ${u.lastName}`.trim() || u.uid,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [basicUsers]
  );

  const handleCreatorChange = (value: string) => {
    if (value === NONE_VALUE) return; // the '-' placeholder is inert
    setSelection(value === "overview" ? { kind: "overview" } : { kind: "creator", id: value });
    if (value !== "overview") {
      setLoadedCreators(prev => (prev.has(value) ? prev : new Set(prev).add(value)));
    }
  };

  const handleAgentChange = (value: string) => {
    if (value === NONE_VALUE) return; // the '-' placeholder is inert
    setSelection({ kind: "agent", uid: value });
    setLoadedAgents(prev => (prev.has(value) ? prev : new Set(prev).add(value)));
  };

  // Each dropdown shows '-' (none) whenever the *other* dropdown owns the selection.
  const creatorValue =
    selection.kind === "overview" ? "overview"
    : selection.kind === "creator" ? selection.id
    : NONE_VALUE;
  const agentValue = selection.kind === "agent" ? selection.uid : NONE_VALUE;

  // Merge creator names into the name map so creator UIDs (e.g. a creator who
  // last edited a CR from the portal) resolve to their stage name, not the raw UID.
  const nameMap = useMemo(() => {
    const m = { ...userNames };
    for (const c of creators) m[c.creatorID] = c.stageName;
    return m;
  }, [userNames, creators]);

  return (
    <AppLayout>
      <div className="max-w-7xl">
        <h1 className="text-2xl font-bold tracking-tight mb-2">Custom Requests</h1>

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="creator-select" className="text-sm font-medium text-zinc-300 shrink-0">
              Select a Creator
            </label>
            <Select value={creatorValue} onValueChange={handleCreatorChange}>
              <SelectTrigger id="creator-select" className="w-64 bg-zinc-800 border-zinc-700">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>-</SelectItem>
                <SelectItem value="overview">Overview</SelectItem>
                {creators.map(c => (
                  <SelectItem key={c.creatorID} value={c.creatorID}>{c.stageName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="agent-select" className="text-sm font-medium text-zinc-300 shrink-0">
              Select a Chat Agent
            </label>
            <Select value={agentValue} onValueChange={handleAgentChange}>
              <SelectTrigger id="agent-select" className="w-64 bg-zinc-800 border-zinc-700">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_VALUE}>-</SelectItem>
                {chatAgents.map(a => (
                  <SelectItem key={a.uid} value={a.uid}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-6">
          {loadedCreators.has("overview") && (
            <div className={selection.kind === "overview" ? "" : "hidden"}>
              <OverviewTab creators={creators} userNames={nameMap} isActive={selection.kind === "overview"} />
            </div>
          )}
          {creators.map(c => (
            loadedCreators.has(c.creatorID) && (
              <div key={c.creatorID} className={selection.kind === "creator" && selection.id === c.creatorID ? "" : "hidden"}>
                <ManagerCreatorTable creatorID={c.creatorID} creatorName={c.stageName} creators={creators} userNames={nameMap} isActive={selection.kind === "creator" && selection.id === c.creatorID} />
              </div>
            )
          ))}
          {chatAgents.map(a => (
            loadedAgents.has(a.uid) && (
              <div key={a.uid} className={selection.kind === "agent" && selection.uid === a.uid ? "" : "hidden"}>
                <ChatAgentTable agentUid={a.uid} agentName={a.name} creators={creators} userNames={nameMap} isActive={selection.kind === "agent" && selection.uid === a.uid} />
              </div>
            )
          ))}
        </div>
      </div>
    </AppLayout>
  );
}
