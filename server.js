// server.js
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");

const app = express();

/* ===== CORS (préflight OPTIONS inclus) ===== */
app.use(cors({
  origin: true,                    // reflète l'origine du front (localhost, IP…)
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
  optionsSuccessStatus: 204
}));


/* ===== Body parser JSON ===== */
app.use(express.json({ limit: "1mb" }));

/* ===== Connexion MySQL (pool) ===== */
const pool = mysql.createPool({
  host: "localhost",
  user: "root",
  password: "8748Mkrs",
  database: "restaurant_lorientale",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Vérification au démarrage
(async () => {
  try {
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    console.log("✅ Connecté à MySQL !");
  } catch (err) {
    console.error("❌ Impossible de se connecter à MySQL :", err.message);
    process.exit(1);
  }
})();

/* ===== Healthcheck simple ===== */
app.get("/ping", (req, res) => res.json({ ok: true }));

app.post("/confirmCommande", async (req, res) => {
  try {
    const { table_numero, items } = req.body || {};

    if (!table_numero || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: "Paramètres invalides" });
    }

    const rows = items.map(it => ([
      String(table_numero),
      it.plat_id ?? null,
      it.plat_nom ?? null,
      Number(it.quantite) || 0,
      Number(it.prix_unitaire) || 0,
      Number(it.prix_total) || 0,
      it.accompagnements ?? "",
      it.commentaire ?? ""
    ]));

    console.log("📄 Rows à insérer :", rows);

    const placeholders = rows.map(() => "(?,?,?,?,?,?,?,?)").join(",");
    const sql = `
      INSERT INTO commandes
      (table_numero, plat_id, plat_nom, quantite, prix_unitaire, prix_total, accompagnements, commentaire)
      VALUES ${placeholders}
    `;
    const flatParams = rows.flat();

    const [result] = await pool.execute(sql, flatParams);
    console.log("✅ Commandes insérées, rows:", result.affectedRows);

    return res.status(200).json({ success: true, inserted: result.affectedRows });
  } catch (err) {
    console.error("❌ Erreur /confirmCommande :", err);  // <-- Affiche l'erreur complète
    return res.status(500).json({ success: false, error: err.message }); // <-- Affiche l'erreur dans le front
  }
});
/* ===== Lancement serveur ===== */
const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 Serveur Node.js lancé sur http://0.0.0.0:${PORT}`);
});
