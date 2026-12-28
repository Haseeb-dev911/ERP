import { useState } from "react";
import { Star } from "@/components/field";
import { ImportModal } from "@/components/files";
import { today } from "@/lib/format";
import { useCompany } from "../lib";

export function ImportAttendance({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  const [month, setMonth] = useState(today().slice(0, 7));
  return (
    <ImportModal title="Import attendance" path={`${api}/leaves/import`} templatePath={`${api}/leaves/import/template`}
      extra={{ month, recordDate: today() }} onClose={onClose}>
      <label className="block"><span className="label">Payroll month<Star /></span><input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
    </ImportModal>
  );
}
