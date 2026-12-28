import { redirect } from "next/navigation";

// The scorecard is a section of each company page now, and the ranked table
// is under More. The URL survives so nothing that linked here breaks.
export default function ScorecardRedirect() {
  redirect("/more#setups");
}
