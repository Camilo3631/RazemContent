import 'dotenv/config';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

const router = Router();

const MAX_INTENTOS = 5;
const MINUTOS_EXPIRACION = 6;
const CAMPOS_CODIGO = {
  loginCodigoVerificacion: '',
  loginCodigoExpiracion: '',
  loginIntentos: ''
};

const transporte = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

const plantillaCodigo = (codigo) => `
  <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 16px; color: #000000;">

    <h1 style="font-size: 26px; text-align: center; color: #1d4ed8; margin: 0 0 16px; padding-bottom: 16px; border-bottom: 1px solid #1d4ed8;">
      Tu código de verificación
    </h1>

    <p style="font-size: 18px; margin: 24px 0; text-align: center;">
      Ingresa este código para entrar a tu cuenta RazemContent:
    </p>

    <div style="background-color: #bfdbfe; background-image: linear-gradient(135deg, #eff6ff 0%, #60a5fa 100%); border: 2px solid #2563eb; border-radius: 12px; padding: 28px; text-align: center;">
      <span style="color: #0b1f5c; font-size: 44px; font-weight: bold; letter-spacing: 8px;">${codigo}</span>
    </div>

  </div>
`;

router.post('/login', async (req, res) => {
  try {
   const { email, password } = req.body;

   if (!email || !password) {
      return res.status(400).json({ message: 'Email y contraseña son obligatorios' });
    }

    const users = req.app.locals.db.collection('users');
    const user = await users.findOne({ email: String(email) });

    if (!user || !(await bcrypt.compare(String(password), user.password))) {
      return res.status(400).json({ message: 'Email o contraseña incorrectos' });
    }

    if (user.loginCodigoExpiracion > new Date()) {
      return res.json({ requiereCodigo: true, message: 'Revisa tu correo' });
    }

    const codigo = crypto.randomInt(100000, 1000000).toString();

    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          loginCodigoVerificacion: await bcrypt.hash(codigo, 10),
          loginCodigoExpiracion: new Date(Date.now() + MINUTOS_EXPIRACION * 60 * 1000),
          loginIntentos: 0
        }
       }
     );

     try {
       await transporte.sendMail({
         from: `"RazemContent" <${process.env.EMAIL_USER}>`,
         to: user.email,
         subject: 'RazemContent: tu código de verificación',
         text: `Tu código es ${codigo}. Caduca en ${MINUTOS_EXPIRACION} minutos.`,
         html: plantillaCodigo(codigo)
       });
     } catch (errorCorreo) {
       await users.updateOne({ _id: user._id }, {$unset: CAMPOS_CODIGO });
       throw errorCorreo;
     }

     res.json({ requiereCodigo: true, message: 'Te enviamos un código al correo' });

  } catch (error) {
    console.log(error);
    res.status(500).json({ message:'Error del servidor' });
  }
});

router.post('/login/verify', async (req, res) => {
  try {
    const { email, codigo } = req.body;

    if (!email || !codigo) {
      return res.status(400).json({ message: 'Email y código son obligatorios' });
    }

    const users = req.app.locals.db.collection('users');
    const filtro = { email: String(email) };

    const { modifiedCount } = await users.updateOne(
      {
        ...filtro,
        loginCodigoExpiracion: { $gt: new Date() },
        loginIntentos: { $lt: MAX_INTENTOS }
      },
      { 
        $inc: { loginIntentos: 1 } }
     );

     const user = modifiedCount ? await users.findOne(filtro) : null;

     if (!user?.loginCodigoVerificacion ||
        !(await bcrypt.compare(String(codigo), user.loginCodigoVerificacion))) {
      return res.status(400).json({ message: 'Código incorrecto o caducado' });
     }

     await users.updateOne({ _id: user._id }, { $unset: CAMPOS_CODIGO });

     const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '24h' });
  
     res.cookie('token', token, {
       httpOnly: true,
       secure: true,
       sameSite: 'none',
       maxAge: 24 * 60 * 60 * 1000
     });

     res.json({
       user: { id: user._id, username: user.username, email: user.email },
       message: 'Login exitoso'
     });

   } catch (error) {
     console.log(error);
     res.status(500).json({ message: 'Error del servidor' });
   }
});

export default router;
