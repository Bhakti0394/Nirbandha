import {
  Accessibility,
  CalendarClock,
  Captions,
  Car,
  Clock,
  Coffee,
  DoorOpen,
  FileText,
  Footprints,
  Hand,
  Keyboard,
  Laptop,
  Leaf,
  ListChecks,
  MessageSquare,
  Mic,
  MonitorPlay,
  Timer,
  Users,
  VolumeX,
  Wifi,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import { ACCESS_FEATURES, type AccessFeature } from "./jobs-data";

/**
 * Short chip label for each need. The full name stays in the needs editor and
 * the Passport; chips and job cards use the short label so a pill stays small.
 */
export const SHORT_NEED_LABELS: Partial<Record<AccessFeature, string>> = {
  keyboard_friendly: "Keyboard-friendly",
  remote_work: "Remote or hybrid",
  screen_reader: "Screen reader",
  captioned_meetings: "Captioned meetings",
  flexible_hours: "Flexible hours",
  quiet_workspace: "Quiet workspace",
};

export function shortNeedLabel(key: AccessFeature): string {
  return SHORT_NEED_LABELS[key] ?? ACCESS_FEATURES[key];
}

/** One icon per shared need name, used by chips everywhere. */
export const NEED_ICONS: Record<AccessFeature, LucideIcon> = {
  screen_reader: MonitorPlay,
  magnification: ZoomIn,
  accessible_documents: FileText,
  advance_agenda: CalendarClock,
  accessible_parking: Car,
  speech_to_text: Mic,
  sensory_friendly_space: Leaf,
  no_timed_tests: Timer,
  caregiver_leave: CalendarClock,
  job_coach_support: Users,
  accessible_application: Laptop,
  keyboard_friendly: Keyboard,
  assistive_tech: Wifi,
  sign_interpreter: Hand,
  captions_first: Captions,
  captioned_meetings: Captions,
  text_communication: MessageSquare,
  chat_interviews: MessageSquare,
  step_free_access: Footprints,
  accessible_washrooms: Accessibility,
  accessible_transport: Footprints,
  accessible_workplace: DoorOpen,
  remote_hybrid_option: Laptop,
  plain_language: FileText,
  clear_interview_formats: ListChecks,
  quiet_workspace: VolumeX,
  written_instructions: FileText,
  extended_time_assessments: Timer,
  flexible_hours: Clock,
  remote_days: Laptop,
  rest_breaks: Coffee,
  leave_flexibility: CalendarClock,
  flexible_work: Clock,
  remote_work: Laptop,
  accessible_interview: CalendarClock,
};
