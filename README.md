<div align="center">

# Azcord

**A lightweight, flat-file social platform built with PHP.**

[![PHP](https://img.shields.io/badge/PHP-8.0%2B-777BB4?style=for-the-badge&logo=php&logoColor=white)](https://www.php.net/)
[![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](./LICENSE)
[![Status](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)]()

[Features](#-features) • [Installation](#-installation) • [Usage](#-usage)

</div>

---

## 📖 Overview

**Azcord** is a simple yet powerful social media application that runs entirely on **PHP** without the need for a traditional database like MySQL. It uses a **JSON flat-file storage system** to manage users, posts, comments, and messages, making it incredibly easy to deploy and experiment with.

## 🚀 Features

- **📂 Zero-Database Architecture**: All data is stored in local JSON files (`/data`), making backups and portability a breeze.
- **💬 Real-Time Messaging**:
  - **Direct Messages**: Private conversations between users.
  - **Group Chats**: Create groups, add members, and chat in real-time.
- **📝 Social Feed**:
  - Create posts with text and images.
  - Like and comment on posts.
  - Delete your own content.
- **👥 User Management**:
  - User registration and authentication.
  - Profile photo uploads.
  - "People" directory to find other users.
- **🔒 Security**:
  - CSRF protection on all forms.
  - Secure password hashing.
  - Session management.

## 🛠️ Technology Stack

- **Backend**: PHP (Vanilla)
- **Frontend**: HTML5, CSS3, JavaScript (Vanilla)
- **Data Storage**: JSON Files

## 💻 Installation

Getting Azcord up and running is simple.

1.  **Clone the repository**
    ```bash
    git clone https://github.com/fuad-ismayil/Azcord.git
    cd azcord
    ```

2.  **Start the server**
    You can use the built-in PHP development server:
    ```bash
    php -S localhost:8000
    ```

3.  **Access the app**
    Open your browser and navigate to:
    ```
    http://localhost:8000
    ```

## 📂 Project Structure

```text
azcord/
├── assets/          # CSS and JS files
├── data/            # JSON data storage (users, posts, etc.)
├── images/          # User uploads (profiles, posts)
├── index.php        # Main application logic
├── lib.php          # Helper functions and storage logic
└── README.md        # This file
```

## 🤝 Contributing

Contributions are welcome! Feel free to submit a Pull Request.

---

<div align="center">
  <sub>Built with ❤️ by fuad-ismayil</sub>
</div>
