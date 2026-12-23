// @ts-check

export default {
  translation: {
    appName: 'Task Manager',
    fields: {
      firstName: 'First name',
      lastName: 'Last name',
      email: 'Email',
      password: 'Password',
    },
    validation: {
      required: 'Must not be empty',
      users: {
        emailInvalid: 'Invalid email',
        emailTaken: 'This email is already registered',
        passwordLength: 'Must be at least 3 characters',
      },
    },
    flash: {
      session: {
        create: {
          success: 'You are logged in',
          error: 'Wrong email or password',
        },
        delete: {
          success: 'You are logged out',
        },
      },
      users: {
        create: {
          error: 'Failed to register',
          success: 'User registered successfully',
        },
        update: {
          error: 'Failed to update user',
          success: 'User updated successfully',
        },
        delete: {
          error: 'Failed to delete user',
          success: 'User deleted successfully',
        },
        denied: 'You cannot update or delete another user',
      },
      authError: 'Access denied! Please login',
    },
    layouts: {
      application: {
        users: 'Users',
        signIn: 'Login',
        signUp: 'Register',
        signOut: 'Logout',
        copyright: '© Hexlet Ltd, 2021',
      },
    },
    views: {
      session: {
        new: {
          signIn: 'Login',
          submit: 'Login',
        },
      },
      users: {
        id: 'ID',
        fullName: 'Full name',
        email: 'Email',
        createdAt: 'Created at',
        actions: 'Actions',
        index: {
          title: 'Users',
        },
        new: {
          submit: 'Save',
          signUp: 'Register',
        },
        edit: {
          title: 'Edit user',
          submit: 'Edit',
        },
        buttons: {
          edit: 'Edit',
          delete: 'Delete',
        },
      },
      welcome: {
        index: {
          hello: 'Hello from Hexlet!',
          description: 'Practical programming courses',
          more: 'Learn more',
        },
      },
    },
  },
};
