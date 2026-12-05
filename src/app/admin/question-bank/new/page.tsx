import { redirect } from "next/navigation";

/** Admins read the bank only; writing a question is the interview expert's job (expert portal). */
export default function NewQuestionPage() {
  redirect("/admin/question-bank");
}
