import type { ReactNode } from "react";
import type { DocPair, DocParty } from "@/features/invoices/document/model";
import { FONT_SANS, PRINT } from "@/features/invoices/document/palette";
import type { DocStyle, Primitives } from "@/features/invoices/document/primitives";
import type { OfferDocument, OfferDocRow } from "./model";

/**
 * The one look of an offer: the company with its logo and the offer's number
 * on top, a band of the company's colour, the client and the company side by
 * side, the subject and the introduction, the items (grouped, optional ones
 * marked), the totals with the amount in the colour, the closing words, the
 * signature and the footer. Drawn by the same primitives as the invoices, so
 * the PDF and the previews are one picture.
 */

const PAD = { top: 40, side: 44, bottom: 64 } as const;

const micro = (color: string = PRINT.muted): DocStyle => ({
  fontFamily: FONT_SANS,
  fontSize: 6.8,
  fontWeight: 600,
  letterSpacing: 0.9,
  textTransform: "uppercase",
  color,
  lineHeight: 1.3,
});

const body = (color: string = PRINT.ink): DocStyle => ({
  fontFamily: FONT_SANS,
  fontSize: 8.8,
  lineHeight: 1.45,
  color,
});

const border = (side: "Top" | "Bottom" | "Left" | "Right", width: number, color: string): DocStyle => ({
  [`border${side}Width`]: width,
  [`border${side}Color`]: color,
  [`border${side}Style`]: "solid",
});

const pairText = (pair: DocPair) => (pair.label ? `${pair.label}: ${pair.value}` : pair.value);

export function OfferTemplate({ doc, P }: { doc: OfferDocument; P: Primitives }): ReactNode {
  const { Page, View, Text } = P;
  return (
    <Page
      style={{
        backgroundColor: PRINT.paper,
        paddingTop: PAD.top,
        paddingBottom: PAD.bottom,
        paddingLeft: PAD.side,
        paddingRight: PAD.side,
        fontFamily: FONT_SANS,
        color: PRINT.ink,
      }}
    >
      <View
        fixed
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, backgroundColor: doc.accent }}
      />
      <Header doc={doc} P={P} />

      <View style={{ flexDirection: "row", marginTop: 24 }}>
        <View style={{ width: "50%", paddingRight: 14 }}>
          <Party party={doc.customer} P={P} accent={doc.accent} />
        </View>
        <View style={{ width: "50%", paddingLeft: 14 }}>
          <Party party={doc.supplier} P={P} accent={doc.accent} />
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          marginTop: 18,
          paddingTop: 10,
          paddingBottom: 10,
          ...border("Top", 0.6, PRINT.hairline),
          ...border("Bottom", 0.6, PRINT.hairline),
        }}
      >
        {doc.dates.map((pair) => (
          <View key={pair.label} style={{ flexGrow: 1, flexBasis: 0, paddingRight: 10 }}>
            <Text style={micro()}>{pair.label}</Text>
            <Text style={{ ...body(), fontWeight: 600, marginTop: 3 }}>{pair.value}</Text>
          </View>
        ))}
      </View>

      {doc.subject && (
        <Text style={{ fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, marginTop: 20, lineHeight: 1.3 }}>
          {doc.subject}
        </Text>
      )}
      {doc.intro && (
        <Text style={{ ...body(PRINT.soft), marginTop: doc.subject ? 6 : 20 }}>{doc.intro}</Text>
      )}

      <Items doc={doc} P={P} />

      <View wrap={false} style={{ flexDirection: "row", marginTop: 16 }}>
        <View style={{ width: "52%", paddingRight: 18 }}>
          {doc.vatNote && <Text style={body(PRINT.muted)}>{doc.vatNote}</Text>}
        </View>
        <View style={{ width: "48%" }}>
          {doc.totals.map((pair, index) => (
            <View
              key={pair.label}
              style={{ flexDirection: "row", justifyContent: "space-between", marginTop: index === 0 ? 0 : 5 }}
            >
              <Text style={body(PRINT.soft)}>{pair.label}</Text>
              <Text style={{ ...body(), textAlign: "right" }}>{pair.value}</Text>
            </View>
          ))}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: doc.totals.length ? 10 : 0,
              paddingTop: 9,
              paddingLeft: 10,
              ...border("Left", 3, doc.accent),
              ...border("Top", 0.6, PRINT.hairline),
            }}
          >
            <Text style={{ ...body(), fontWeight: 600, fontSize: 9.5 }}>{doc.grandTotal.label}</Text>
            <Text
              style={{
                fontFamily: FONT_SANS,
                fontSize: 16,
                fontWeight: 700,
                textAlign: "right",
                lineHeight: 1.2,
                color: doc.accent,
              }}
            >
              {doc.grandTotal.value}
            </Text>
          </View>
        </View>
      </View>

      {doc.closing && <Text style={{ ...body(PRINT.soft), marginTop: 22 }}>{doc.closing}</Text>}

      {doc.signature && (
        <View wrap={false} style={{ marginTop: 22, width: "50%" }}>
          <Text style={micro()}>{doc.signature.heading}</Text>
          {doc.signature.lines.map((line, index) => (
            <Text
              key={`s${index}`}
              style={{ ...body(index === 0 ? PRINT.ink : PRINT.soft), fontWeight: index === 0 ? 600 : 400, marginTop: index === 0 ? 4 : 0 }}
            >
              {line}
            </Text>
          ))}
        </View>
      )}

      <View
        fixed
        style={{
          position: "absolute",
          bottom: 26,
          left: PAD.side,
          right: PAD.side,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
          paddingTop: 8,
          ...border("Top", 0.6, PRINT.hairline),
        }}
      >
        <Text style={{ ...body(PRINT.muted), fontSize: 7.4, width: "78%" }}>{doc.footer ?? ""}</Text>
        <Text
          fixed
          style={{ fontFamily: FONT_SANS, color: PRINT.muted, fontSize: 7.4, width: "22%", textAlign: "right" }}
          render={({ pageNumber, totalPages }) => doc.pageLabel(pageNumber, totalPages)}
        />
      </View>
    </Page>
  );
}

type BlockProps = { doc: OfferDocument; P: Primitives };

function Header({ doc, P }: BlockProps) {
  // Named apart from <Image>: this is the primitive of the medium (react-pdf or DOM), not an <img>.
  const { View, Text, Image: Picture } = P;
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-end",
        paddingTop: 8,
        paddingBottom: 16,
        ...border("Bottom", 0.6, PRINT.hairline),
      }}
    >
      <View style={{ width: "55%", paddingRight: 16, flexDirection: "row", alignItems: "center" }}>
        {doc.logo && (
          <View style={{ width: 52, height: 52, marginRight: 12, justifyContent: "center" }}>
            <Picture src={doc.logo} style={{ width: 52, height: 52, objectFit: "contain" }} />
          </View>
        )}
        <Text style={{ fontFamily: FONT_SANS, fontSize: 15, fontWeight: 600, lineHeight: 1.25, flexShrink: 1 }}>
          {doc.supplier.name}
        </Text>
      </View>
      <View style={{ width: "45%", alignItems: "flex-end" }}>
        <Text style={{ ...micro(doc.accent), textAlign: "right" }}>{doc.title}</Text>
        <Text
          style={{
            fontFamily: FONT_SANS,
            fontSize: 21,
            fontWeight: 600,
            color: doc.accent,
            marginTop: 4,
            textAlign: "right",
            lineHeight: 1.2,
          }}
        >
          {doc.number}
        </Text>
        {doc.version && (
          <Text style={{ ...body(PRINT.muted), textAlign: "right", marginTop: 2 }}>{doc.version}</Text>
        )}
      </View>
    </View>
  );
}

function Party({ party, P, accent }: { party: DocParty; P: Primitives; accent: string }) {
  const { View, Text } = P;
  return (
    <View>
      <Text style={micro(accent)}>{party.heading}</Text>
      <View style={{ marginTop: 6 }}>
        <Text style={{ ...body(), fontSize: 10, fontWeight: 600, lineHeight: 1.3 }}>{party.name}</Text>
        {party.lines.map((line, index) => (
          <Text key={`l${index}`} style={{ ...body(PRINT.soft), marginTop: index === 0 ? 3 : 0 }}>
            {line}
          </Text>
        ))}
        {party.ids.length > 0 && (
          <View style={{ marginTop: 5 }}>
            {party.ids.map((pair) => (
              <Text key={pair.label} style={body(PRINT.soft)}>
                {pairText(pair)}
              </Text>
            ))}
          </View>
        )}
        {party.contact.map((line, index) => (
          <Text key={`c${index}`} style={{ ...body(PRINT.muted), marginTop: index === 0 ? 5 : 0 }}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Items({ doc, P }: BlockProps) {
  const { View, Text } = P;
  const vat = doc.vatPayer;
  const discount = doc.showDiscount;
  // item, quantity, unit price, discount, VAT, total
  const widths = (
    vat && discount
      ? [34, 13, 16, 11, 8, 18]
      : vat
        ? [43, 13, 16, 0, 8, 20]
        : discount
          ? [40, 13, 16, 11, 0, 20]
          : [51, 13, 16, 0, 0, 20]
  ).map((value) => `${value}%`);
  const shown = [true, true, true, discount, vat, true];
  const cell = (index: number, extra: DocStyle = {}): DocStyle => ({
    width: widths[index],
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: index === 0 ? 0 : 6,
    paddingRight: index === 5 ? 0 : 6,
    textAlign: index === 0 ? "left" : "right",
    ...extra,
  });
  const labels = [
    doc.columns.item,
    doc.columns.quantity,
    doc.columns.unitPrice,
    doc.columns.discount,
    doc.columns.vatRate,
    doc.columns.total,
  ];

  return (
    <View style={{ marginTop: 18 }}>
      <View style={{ flexDirection: "row", ...border("Bottom", 1.2, doc.accent) }}>
        {labels.map((label, index) =>
          shown[index] ? (
            <Text key={index} style={{ ...micro(doc.accent), ...cell(index) }}>
              {label}
            </Text>
          ) : null,
        )}
      </View>
      {doc.rows.map((row) => (
        <Row key={row.key} row={row} doc={doc} P={P} cell={cell} shown={shown} />
      ))}
      {doc.emptyItems && (
        <Text style={{ ...body(PRINT.muted), paddingTop: 10, paddingBottom: 10 }}>{doc.emptyItems}</Text>
      )}
    </View>
  );
}

function Row({
  row,
  doc,
  P,
  cell,
  shown,
}: {
  row: OfferDocRow;
  doc: OfferDocument;
  P: Primitives;
  cell: (index: number, extra?: DocStyle) => DocStyle;
  shown: boolean[];
}) {
  const { View, Text } = P;
  if (row.kind === "group") {
    return (
      <View
        wrap={false}
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          marginTop: 10,
          paddingTop: 5,
          paddingBottom: 5,
          paddingLeft: 6,
          paddingRight: 6,
          backgroundColor: PRINT.fill,
        }}
      >
        <Text style={{ ...body(), fontWeight: 600 }}>{row.name}</Text>
        {row.subtotal && <Text style={{ ...body(PRINT.soft), fontWeight: 600 }}>{row.subtotal}</Text>}
      </View>
    );
  }
  const muted = !row.included;
  const color = muted ? PRINT.muted : PRINT.ink;
  const soft = muted ? PRINT.muted : PRINT.soft;
  return (
    <View wrap={false} style={{ flexDirection: "row", ...border("Bottom", 0.6, PRINT.hairline) }}>
      <View style={cell(0)}>
        <Text style={body(color)}>{row.name}</Text>
        {row.description && <Text style={{ ...body(PRINT.muted), fontSize: 7.8 }}>{row.description}</Text>}
        {row.optional && (
          <Text style={{ ...micro(muted ? PRINT.muted : doc.accent), marginTop: 2 }}>
            {muted ? `${doc.optionalLabel} · ${doc.notIncluded}` : doc.optionalLabel}
          </Text>
        )}
      </View>
      <Text style={{ ...body(soft), ...cell(1) }}>{row.quantity}</Text>
      <Text style={{ ...body(soft), ...cell(2) }}>{row.unitPrice}</Text>
      {shown[3] && <Text style={{ ...body(soft), ...cell(3) }}>{row.discount ?? ""}</Text>}
      {shown[4] && <Text style={{ ...body(soft), ...cell(4) }}>{row.vatRate ?? ""}</Text>}
      <Text style={{ ...body(color), fontWeight: 600, ...cell(5) }}>{row.total}</Text>
    </View>
  );
}
