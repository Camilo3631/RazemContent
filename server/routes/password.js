import 'dotenv/config';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import nodemailer from 'nodemailer';

const router = Router();

const MINUTOS_EXPIRACION = 15;
const MIN_LONGITUD_PASSWORD = 8;

const transporte = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        message: 'El email es obligatorio'
      });
    }

    const respuestaGenerica = {
      message: 'Si el email está registrado, recibirás un enlace para restablecer tu contraseña.'
    };
    
    const users = req.app.locals.db.collection('users');
    const user = await users.findOne({ email: String(email) });

    if (!user) {
      return res.json(respuestaGenerica);  
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiracion = new Date(Date.now() + MINUTOS_EXPIRACION * 60 * 1000);
      
    await users.updateOne(
     { _id: user._id },
     {
        $set: {
          resetPasswordToken: hashToken(token),
          resetPasswordExpiracion: expiracion
        }
      }
    );

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

    const enlace = `${frontendUrl}/#/reset-password?token=${token}`;
    
    await transporte.sendMail({
      from: `"RazemContent" <${process.env.EMAIL_USER}>`,
      to: user.email,
      subject: 'Restablecer contraseña',
      html: `
        <div style="font-family: Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 16px; text-align: center;">
          <h2 style="color: #1d4ed8;">Restablecer contraseña</h2>
          <p>Hola ${user.username}</p>
          <p>Hemos recibido una solicitud para restablecer tu contraseña.</p>
          <p style="margin: 24px 0;">
            <a href="${enlace}"
               style="display: inline-block; padding: 12px 24px; background: #2563eb; color: #ffffff; border-radius: 8px; text-decoration: none;">
              Cambiar contraseña
            </a>
          </p>
          <p>Este enlace es válido durante ${MINUTOS_EXPIRACION} minutos.</p>
          <p style="color: #6b7280; font-size: 13px;">Si no lo has pedido tú, ignora este correo. Tu contraseña no cambiará.</p>
        </div>
      `
    });

    res.json(respuestaGenerica);
    
  } catch (error) {
    console.log(error);
  
    res.status(500).json({
     message: 'Error del servidor'
   });
  }
});

router.get('/reset-password/verify', async (req, res) => {
  try {
    const { token } = req.query;

    if (!token) {
      return res.status(400).json({ valid: false });
    }

    const users = req.app.locals.db.collection('users');
    const user = await users.findOne({
      resetPasswordToken: hashToken(String(token)),
      resetPasswordExpiracion: { $gt: new Date() }
    });

    res.json({ valid: Boolean(user) });

  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: 'Error del servidor'
    });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { token, password, confirmPassword } = req.body;

    if (!token || !password || !confirmPassword) {
      return res.status(400).json({
        message: 'Todos los campos son obligatorios'
      });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({
        message: 'Las contraseñas no coinciden'
      });
    }

    if (String(password).length < MIN_LONGITUD_PASSWORD) {
      return res.status(400).json({
        message: `La contraseña debe tener al menos ${MIN_LONGITUD_PASSWORD} caracteres`
      });
    }

    const users = req.app.locals.db.collection('users');
    const user = await users.findOne({
      resetPasswordToken: hashToken(String(token)),
      resetPasswordExpiracion: { $gt: new Date() }
    });

    if (!user) {
      return res.status(400).json({
        message: 'El enlace no es válido o ha caducado. Solicita uno nuevo.'
      });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);

    await users.updateOne(
      { _id: user._id },
      {
        $set: { password: passwordHash },
        $unset: {
          resetPasswordToken: '',
          resetPasswordExpiracion: '',
          loginCodigoVerificacion: '',
          loginCodigoExpiracion: '',
          loginIntentos: ''
        }
      }
    );

    try {
      await transporte.sendMail({
        from: `"RazemContent" <${process.env.EMAIL_USER}>`,
        to: user.email,
        subject: 'Tu contraseña ha sido cambiada',
        html: `
          <h2 style="color: #1d4ed8;">Contraseña actualizada</h2>
          <p>Hola ${user.username}</p>
          <p>Tu contraseña se ha cambiado correctamente.</p>
          <p>Si no has sido tú, contacta con nosotros lo antes posible.</p>
        `
      });
    } catch (mailError) {
      console.log('No se pudo enviar el email de confirmación:', mailError);
    }

    const sesion = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '24h' });

    res.cookie('token', sesion, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge: 24 * 60 * 60 * 1000
    });

    res.json({
      user: { id: user._id, username: user.username, email: user.email },
      message: 'Contraseña actualizada'
    });

  } catch (error) {
    console.log(error);

    res.status(500).json({
      message: 'Error del servidor'
    });
  }
});

export default router;