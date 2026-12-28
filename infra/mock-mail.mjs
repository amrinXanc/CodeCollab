import nodemailer from "nodemailer";
nodemailer.createTransport = () => ({
  sendMail: async ({ to, text }) =>
    process.send({ email: to.address, code: text.match(/\b\d{6}\b/)?.[0] }),
});
