Azcord (PHP + text files)

This is a minimal PHP prototype of Azcord that stores data in text files.

Run (requires PHP 7.4+):

```powershell
cd c:/Users/Fuad/Desktop/Azcord/php
php -S localhost:8000

# then open http://localhost:8000 in your browser
```

Storage:
- `data/users.txt` - each line is a JSON object for a user (id, username, passwordHash, createdAt, lastOnline)
- `data/posts.txt` - each line is a JSON object for a post (id, userId, username, text, imagePath, createdAt)
- `data/comments.txt` - each line is a JSON object for a comment (id, postId, userId, username, text, createdAt)
- `data/dms.txt` - each line is a JSON object for a DM (id, fromId, toId, fromUsername, toUsername, text, createdAt)

Images:
- `images/profilephotos/` - profile images saved as `{userId}.{ext}`
- `images/posts/` - post images saved as `{postId}.{ext}`

Notes:
- This is a demo. For production you should use a real database, secure file handling, CSRF protection and HTTPS.
