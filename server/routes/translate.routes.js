// server/routes/translate.routes.js
import express from "express";
import { translateAndSave, getTranslations } from "../services/translate.service.js";

const router = express.Router();

// Traduce un mensaje y guarda la traducción
router.post("/translate", async (req, res) => {
  const {
    messageId,
    text,
    sourceLanguage = "en",
    targetLanguage = "es",
  } = req.body;

  if (!messageId || !text) {
    return res.status(400).json({ error: "Faltan messageId o text" });
  }

  try {
    const result = await translateAndSave({
      messageId,
      text,
      sourceLanguage,
      targetLanguage,
    });

    res.json(result);
  } catch (err) {
    console.error("Error traduciendo:", err.message);
    res.status(502).json({ error: "No se pudo traducir" });
  }
});

// Devuelve las traducciones ya guardadas de varios mensajes
router.post("/translations", async (req, res) => {
  const { messageIds = [], targetLanguage = "es" } = req.body;

  try {
    const translations = await getTranslations(messageIds, targetLanguage);
    res.json(translations);
  } catch (err) {
    console.error("Error leyendo traducciones:", err.message);
    res.status(500).json({ error: "No se pudieron leer las traducciones" });
  }
});

export default router;