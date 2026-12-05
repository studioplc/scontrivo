import { redirect } from "next/navigation";

/** Moved to the super-administrator area (/admin/system); old links land back on the settings. */
export default function SystemMoved() {
  redirect("/settings");
}
