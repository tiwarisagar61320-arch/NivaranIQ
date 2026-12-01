import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { humanizeLabel } from '@/src/lib/utils';

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (s === 'resolved' || s === 'closed' || s === 'completed' || s === 'verified' || s === 'operational') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        {humanizeLabel(status)}
      </span>
    );
  }
  if (s === 'critical' || s === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        {humanizeLabel(status)}
      </span>
    );
  }
  if (s === 'pending_approval' || s === 'pending_review' || s === 'degraded' || s === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        {humanizeLabel(status)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 whitespace-nowrap">
      <Wrench className="h-3.5 w-3.5 shrink-0" />
      {humanizeLabel(status)}
    </span>
  );
}

export function PriorityText({ priority }: { priority: string }) {
  const p = priority.toLowerCase();
  if (p === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-400 whitespace-nowrap">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        Critical
      </span>
    );
  }
  if (p === 'high') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        High
      </span>
    );
  }
  if (p === 'medium') {
    return <span className="text-xs font-medium text-slate-300 whitespace-nowrap">Medium</span>;
  }
  return <span className="text-xs font-medium text-slate-400 whitespace-nowrap">Low</span>;
}
