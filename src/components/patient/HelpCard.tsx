import { ContactButtons, type PracticeContact } from "@/components/patient/ContactButtons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { ChatIconFilled } from "@/components/ui/icons/purity-icons";
import { cn } from "@/lib/cn";

export interface HelpCardProps {
  title?: string;
  text: string;
  contact: PracticeContact;
  className?: string;
}

/** How to reach a person, at the end of a patient page. */
export function HelpCard({ title = "Need help?", text, contact, className }: HelpCardProps) {
  return (
    <Card className={cn("decor-radial-blue-teal flex flex-col", className)}>
      <CardHeader className="justify-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface shadow-card">
          <ChatIconFilled className="h-5 w-5" aria-hidden="true" />
        </span>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-text-secondary">{text}</p>
        <ContactButtons {...contact} />
      </CardContent>
    </Card>
  );
}
