import {
  Button,
  makeStyles,
  mergeClasses,
  Text,
  tokens,
  Tooltip,
} from "@fluentui/react-components";
import {
  Add20Regular,
  Checkmark12Filled,
  Dismiss20Regular,
} from "@fluentui/react-icons";
import { enterTool } from "../../store/actions";
import { surfaces } from "../../theme/surfaces";
import { useWorkspace } from "../../store/workspace";
import { FormSection } from "../../ui/index";
import {
  MAX_PER_KIND,
  signaturesOf,
  useSignatures,
  type SignatureKind,
} from "../signatures";

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
  },
  note: { color: tokens.colorNeutralForeground3 },
  card: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "64px",
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${surfaces.stroke}`,
    backgroundColor: "#ffffff",
    cursor: "pointer",
    ":hover": { backgroundColor: "#f3f3f3" },
  },
  // The one the armed Sign (or Initials) tool places is outlined and tagged "In use"; the chosen one of a kind whose tool is not armed is only tagged "Default".
  cardOn: { border: `2px solid ${tokens.colorBrandStroke1}` },
  badge: {
    position: "absolute",
    left: tokens.spacingHorizontalS,
    top: tokens.spacingVerticalS,
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXXS,
    padding: `0 ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
  },
  badgeQuiet: { backgroundColor: "#e1e1e1", color: "#424242" },
  kind: { fontWeight: tokens.fontWeightSemibold },
  picture: { maxWidth: "75%", maxHeight: "48px", objectFit: "contain" },
  remove: {
    position: "absolute",
    right: tokens.spacingHorizontalS,
    top: "50%",
    transform: "translateY(-50%)",
    color: "#1b1b1b",
  },
  add: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground1,
    fontFamily: "inherit",
    fontSize: tokens.fontSizeBase300,
    cursor: "pointer",
    ":hover": { backgroundColor: surfaces.hover },
  },
});

/**
 * The signatures and initials that have been made, as cards: the one with the outline is the one the Sign tool places;
 * a click chooses one (and arms the tool when a document is open), × removes it, and the dashed rows make new ones.
 */
export function SignatureList({
  tabId,
  hasDocument,
}: {
  tabId: string;
  hasDocument: boolean;
}): React.JSX.Element {
  const styles = useStyles();
  const signatures = useSignatures((s) => s.signatures);
  const chosen = useSignatures((s) => s.chosen);
  const choose = useSignatures((s) => s.choose);
  const remove = useSignatures((s) => s.remove);
  const openDialog = useSignatures((s) => s.openDialog);
  const armedTool = useWorkspace((s) =>
    s.views[tabId]?.mode === "fillsign" ? s.views[tabId]?.tool : null,
  );

  const section = (kind: SignatureKind, noun: string): React.JSX.Element => {
    // Cards stay in the order they were made; choosing one never moves it. The chosen one (else the newest) is the one the tool places.
    const items = signatures.filter((item) => item.kind === kind);
    const activeId = signaturesOf(signatures, chosen, kind)[0]?.id;
    // Sign and Initials are two tools: only the one that is armed is "in use", so only one tag says so at a time.
    const toolArmed =
      armedTool === (kind === "signature" ? "fs-signature" : "fs-initials");
    return (
      <>
        <Text size={200} className={styles.kind}>
          {kind === "signature" ? "Signature" : "Initials"}
          {items.length > 1 ? " (click one to use it)" : ""}
        </Text>
        {items.map((item, index) => {
          const active = item.id === activeId;
          return (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={`Use this ${noun}`}
              className={mergeClasses(
                styles.card,
                active && toolArmed && styles.cardOn,
              )}
              onClick={() => {
                choose(item.id);
                // With a document open, the next click on the page places it.
                if (hasDocument)
                  enterTool(
                    tabId,
                    "fillsign",
                    kind === "signature" ? "fs-signature" : "fs-initials",
                  );
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  choose(item.id);
                }
              }}
            >
              {active && (
                <span
                  className={mergeClasses(
                    styles.badge,
                    !toolArmed && styles.badgeQuiet,
                  )}
                >
                  {toolArmed && <Checkmark12Filled />}
                  {toolArmed ? "In use" : "Default"}
                </span>
              )}
              <img
                className={styles.picture}
                src={item.dataUrl}
                alt={`Saved ${noun} ${index + 1}`}
              />
              <Tooltip content={`Remove this ${noun}`} relationship="label">
                <Button
                  className={styles.remove}
                  appearance="subtle"
                  size="small"
                  icon={<Dismiss20Regular />}
                  aria-label={`Remove this ${noun}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    remove(item.id);
                  }}
                />
              </Tooltip>
            </div>
          );
        })}
        {items.length < MAX_PER_KIND && (
          <button
            type="button"
            className={styles.add}
            onClick={() => openDialog(true, kind)}
          >
            {items.length === 0 ? `Add ${noun}` : `Add another ${noun}`}
            <Add20Regular />
          </button>
        )}
      </>
    );
  };

  return (
    <FormSection title="Signatures and initials" last>
      <div
        className={styles.root}
        role="group"
        aria-label="Signatures and initials"
      >
        {section("signature", "signature")}
        {section("initials", "initials")}
        <Text size={200} className={styles.note}>
          Saved on this computer only. These are images of your signature and
          initials, not certified digital signatures.
        </Text>
      </div>
    </FormSection>
  );
}
