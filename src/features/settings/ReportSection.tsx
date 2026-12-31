// Settings › Report a problem: what a report is, and its window (shell/ErrorReport.tsx).
import { Box } from "@/features/panel/ui";
import { useErrorReport } from "@/stores/errorReport";
import { t } from "@/i18n";
import { Item, Row } from "./parts";

export function ReportSection() {
  return (
    <Item id="report" flush>
      <Box className="px-5">
        <Row title={t("Write a report")} detail={t("The report will be public on GitHub. Nothing is shared until you send it there yourself.")}>
          <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => useErrorReport.getState().show()}>
            {t("Report a problem")}
          </button>
        </Row>
      </Box>
    </Item>
  );
}
