
import { MongoClient } from 'mongodb'

const TRANSLATOR_URL = process.env.TRANSLATOR_URL || 'http://127.0.0.1:8000'
const MONGO_URI = process.env.MongoURI

let collection
let client

async function getCollection() {
  if (collection) return collection

  client = new MongoClient(MONGO_URI)
  await client.connect()

  collection = client.db('razem_chat').collection('translations')

  await collection.createIndex(
    { messageId: 1, targetLanguage: 1 },
    { unique: true }
  )

  return collection
}

async function callTranslator(text, source, target) {
  const res = await fetch(`${TRANSLATOR_URL}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ text, source, target })
  })

  if (!res.ok) {
    throw new Error(`Translator ${res.status}: ${await res.text()}`)
  }

  const data = await res.json()
  return data.translated
}

export async function translateAndSave({
  messageId,
  text,
  sourceLanguage,
  targetLanguage
}) {
  const col = await getCollection()
  const id = String(messageId)

  const existing = await col.findOne({
    messageId: id,
    targetLanguage
  })

  if (existing) {
    return {
      translated: existing.translated,
      cached: true
    }
  }

  const translated = await callTranslator(
    text,
    sourceLanguage,
    targetLanguage
  )

  await col.updateOne(
    { messageId: id, targetLanguage },
    {
      $set: {
        translated,
        sourceLanguage,
        createdAt: new Date()
      }
    },
    { upsert: true }
  )

  return {
    translated,
    cached: false
  }
}

export async function getTranslations(messageIds, targetLanguage) {
  const col = await getCollection()

  const docs = await col.find({
    messageId: { $in: messageIds.map(String) },
    targetLanguage
  }).toArray()

  return Object.fromEntries(
    docs.map(d => [d.messageId, d.translated])
  )
}
