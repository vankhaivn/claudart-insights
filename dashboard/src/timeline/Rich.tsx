// A sentence with its *marked* parts, the figures it is there for, standing out from the words around them.
export const Rich = ({ text }: { text: string }) => <>{text.split("*").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>;
