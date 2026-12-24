export function HashTarget({ title }: { title: string }) {
  return (
    <div>
      <h1>{title}</h1>
      <div style={{ height: "200vh" }} />
      <h2 id="details">Details</h2>
      <div style={{ height: "200vh" }} />
    </div>
  );
}
