// Hexcore Panel › Social: the colours given to friends' rows, to take away together.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { Item, Row, Rows } from "@/features/settings/parts";
import { useFriendColors } from "@/stores/friendColors";
import { t } from "@/i18n";

export function FriendColorsPanel() {
  const n = useFriendColors((s) => Object.keys(s.colors).length);
  const [asking, setAsking] = useState(false);
  return (
    <Rows title={t("Friends list")}>
      <Item id="friendColors">
        <Row title={t("Friend row colours")} detail={t("Right-click a friend to give their row a colour. Coloured now: {n}.", { n })}>
          <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={n === 0} onClick={() => setAsking(true)}>
            <Trash2 size={12} /> {t("Clear")}
          </button>
        </Row>
      </Item>
      <ConfirmDialog
        open={asking}
        title={t("Clear every row colour?")}
        confirmLabel={t("Clear")}
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          useFriendColors.setState({ colors: {} });
          setAsking(false);
        }}
      >
        {t("The colours of {n} friends are taken away on this computer.", { n })}
      </ConfirmDialog>
    </Rows>
  );
}
