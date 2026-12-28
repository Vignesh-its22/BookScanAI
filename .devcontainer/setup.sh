#!/usr/bin/env bash
set -e

sudo apt-get update
sudo apt-get install -y --no-install-recommends default-mysql-server libgl1 libglib2.0-0 tesseract-ocr

sudo service mysql start
sudo mysql -e "ALTER USER 'root'@'localhost' IDENTIFIED WITH mysql_native_password BY 'bookscan123'; FLUSH PRIVILEGES;" || true
sudo mysql -u root -pbookscan123 < database/schema.sql

cp -n backend/.env.example backend/.env || true
sed -i 's|mysql+pymysql://root:your_password@localhost:3306/bookscan_ai|mysql+pymysql://root:bookscan123@localhost:3306/bookscan_ai|' backend/.env

pip install -r backend/requirements.txt
(cd frontend && npm install)

echo "BookScan AI Codespace setup complete!"
