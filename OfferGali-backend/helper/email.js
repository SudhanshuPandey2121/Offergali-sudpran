import nodemailer from "nodemailer"
import dotenv from "dotenv"
import fs from "fs"
dotenv.config()

const transport = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL,
        pass: process.env.PASS
    }
})

const HTMLTemplate = fs.readFileSync("./helper/email.html", 'utf-8')

export {
    HTMLTemplate,
    transport
}


