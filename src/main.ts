import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("App container not found");
}

app.innerHTML = `
  <h1>Chronodaily</h1>
  <p>Arrange the items from oldest to newest.</p>
  <div id="game"></div>
`;
